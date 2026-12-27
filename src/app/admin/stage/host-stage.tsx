"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track, type RemoteParticipant, type RemoteTrack, type RemoteTrackPublication } from "livekit-client";
import { Badge, Button, Card, Icon, LiveDot, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { LyricLine } from "@/lib/domain/lyrics";
import { isAirChoiceActive, pickOnAir, type AirChoice } from "@/lib/domain/stage";
import { LyricsView } from "@/components/karaoke/lyrics-view";
import { StageVisualizer, VISUAL_MODES, type VisualMode } from "@/components/stage/visualizer";
import { Slider } from "@/components/live/go-live";
import { AirPanel } from "./air-panel";
import { HostMixer } from "./host-mixer";
import { usePerforming } from "./use-performing";
import { ghostOf } from "@/components/player/lcd";
import { getHostLiveToken, getStageLyrics } from "@/app/live-actions";

type Live = { identity: string; song: string; performers: string; performanceId: string | null };
type Pos = {
  performanceId: string;
  identity: string;
  ms: number;
  at: number;
  playing: boolean;
  mode: "singer" | "minus";
  videoHasLyrics: boolean;
  trackMs: number;
  durationMs: number;
  latencyMs: number | null;
  visual: { mode: VisualMode; preset: number } | null;
};
type View = "auto" | "lyrics" | "screen";
/** The host's own settings — independent of the performer's, remembered in this browser. */
type HostSettings = {
  volume: number;
  voiceVol: number;
  musicVol: number;
  syncMs: number;
  lyricsDelay: number;
  view: View;
  /** The stage window's moving background, and how many times "next pattern" was pressed. */
  visual: VisualMode;
  visualStep: number;
};
type Mixer = {
  ctx: AudioContext;
  voiceBus: GainNode;
  musicBus: GainNode;
  voiceDelay: DelayNode;
  musicDelay: DelayNode;
  master: GainNode;
  /** Voice and music together before the host's volume: what the visualizer follows. */
  visual: GainNode;
  voiceMeter: AnalyserNode;
  musicMeter: AnalyserNode;
  sources: Map<string, { node: MediaStreamAudioSourceNode; el: HTMLMediaElement; bus: GainNode; identity: string }>;
};

const STORAGE_KEY = "karaoke.live.host.v2"; // v2: absolute settings (performer sends unmixed audio)
/** Who the host put on air. Its own key: a live decision shared with the output window, not a saved setting. */
const AIR_KEY = "karaoke.live.host.air";
const DEFAULTS: HostSettings = { volume: 100, voiceVol: 100, musicVol: 80, syncMs: 80, lyricsDelay: 150, view: "auto", visual: "milkdrop", visualStep: 0 };
const STALE_MS = 1500;
const OUTPUT_CHANNEL = "karaoke-stage-output";
const OUTPUT_URL = "/admin/stage/output";
/** The stage tab's window name: lets the button find an open stage tab again instead of opening a second one. */
const OUTPUT_NAME = "karaoke-stage-output";
const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

function loadSettings(): HostSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<HostSettings>) };
  } catch {
    /* storage unavailable */
  }
  return DEFAULTS;
}

function loadAirChoice(): AirChoice {
  try {
    return JSON.parse(window.localStorage.getItem(AIR_KEY) ?? "null") as AirChoice;
  } catch {
    return null;
  }
}

function parseMeta(p: RemoteParticipant): Live {
  let meta: { performanceId?: string; song?: string; performers?: string } = {};
  try {
    meta = JSON.parse(p.metadata || "{}");
  } catch {
    /* ignore */
  }
  return { identity: p.identity, song: meta.song ?? "", performers: meta.performers ?? p.name ?? "", performanceId: meta.performanceId ?? null };
}

function buildMixer(): Mixer {
  const ctx = new AudioContext({ latencyHint: "playback" });
  const voiceBus = ctx.createGain();
  const musicBus = ctx.createGain();
  const voiceDelay = ctx.createDelay(1);
  const musicDelay = ctx.createDelay(1);
  const master = ctx.createGain();
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -2;
  lim.knee.value = 0;
  lim.ratio.value = 20;
  lim.attack.value = 0.002;
  lim.release.value = 0.1;
  const voiceMeter = ctx.createAnalyser();
  const musicMeter = ctx.createAnalyser();
  voiceBus.connect(voiceDelay).connect(master);
  musicBus.connect(musicDelay).connect(master);
  voiceDelay.connect(voiceMeter);
  musicDelay.connect(musicMeter);
  master.connect(lim).connect(ctx.destination);
  const visual = ctx.createGain();
  voiceDelay.connect(visual);
  musicDelay.connect(visual);
  return { ctx, voiceBus, musicBus, voiceDelay, musicDelay, master, visual, voiceMeter, musicMeter, sources: new Map() };
}

/**
 * Host side: receives the performer's voice, music and stage picture and mixes them HERE with the
 * host's own settings. Share THIS tab with sound to Discord (Go Live) to broadcast the performance.
 */
export function HostStage({
  t,
  k,
  variant = "control",
  eventId = null,
}: {
  t: Dictionary["live"];
  k: Dictionary["karaoke"];
  variant?: "control" | "output";
  /** The active event: its "performing" performance is on air by default. */
  eventId?: string | null;
}) {
  const [status, setStatus] = useState<"idle" | "connecting" | "connected" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState<Live[]>([]);
  const [settings, setSettings] = useState<HostSettings>(DEFAULTS);
  const [lines, setLines] = useState<LyricLine[] | null>(null);
  const [info, setInfo] = useState<Pos | null>(null);
  const [screenTrack, setScreenTrack] = useState<RemoteTrack | null>(null);
  const hasScreen = !!screenTrack;
  const roomRef = useRef<Room | null>(null);
  const mixer = useRef<Mixer | null>(null);
  const audioBox = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const voiceBar = useRef<HTMLDivElement>(null);
  const musicBar = useRef<HTMLDivElement>(null);
  const pos = useRef<Pos | null>(null);
  const lyricsFor = useRef<string | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Exactly one performer is on air: the one whose turn it is in the queue, unless the host decides otherwise.
  const performingId = usePerforming(eventId);
  const [airChoice, setAirChoice] = useState<AirChoice>(null);
  const onAir = pickOnAir(live, airChoice, performingId);
  const onAirRef = useRef<string | null>(null);
  onAirRef.current = onAir;
  const chooseAir = (choice: AirChoice) => {
    setAirChoice(choice);
    try {
      window.localStorage.setItem(AIR_KEY, JSON.stringify(choice));
    } catch {
      /* storage unavailable: the choice still works in this window */
    }
  };

  useEffect(() => {
    setSettings(loadSettings());
    setAirChoice(loadAirChoice());
    // Named, so the Stage page's button finds this tab again instead of opening a second one.
    if (variant === "output") window.name = OUTPUT_NAME;
  }, [variant]);
  // Settings changed in another window (the control page drives the output window)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setSettings(loadSettings());
      if (e.key === AIR_KEY) setAirChoice(loadAirChoice());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Output window ⇄ control page: while the output window plays, the control page stays silent
  const [outputAlive, setOutputAlive] = useState(false);
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(OUTPUT_CHANNEL);
    if (variant === "output") {
      if (status !== "connected") return () => ch.close();
      const ping = () => ch.postMessage("alive");
      const bye = () => ch.postMessage("closed");
      ping();
      const id = setInterval(ping, 1500);
      window.addEventListener("pagehide", bye);
      return () => {
        clearInterval(id);
        bye();
        window.removeEventListener("pagehide", bye);
        ch.close();
      };
    }
    let last = 0;
    ch.onmessage = (e) => {
      if (e.data === "alive") {
        last = performance.now();
        setOutputAlive(true);
      } else if (e.data === "closed") {
        last = 0;
        setOutputAlive(false);
      }
    };
    const id = setInterval(() => {
      if (last && performance.now() - last > 4000) {
        last = 0;
        setOutputAlive(false);
      }
    }, 1000);
    return () => {
      clearInterval(id);
      ch.close();
    };
  }, [variant, status]);
  // The stage window: a separate browser tab with the picture, caption and sound, shared in Discord (Go Live).
  const outputWin = useRef<Window | null>(null);
  const [outputNote, setOutputNote] = useState<null | "opened" | "focused" | "blocked">(null);
  const openOutput = () => {
    // Everything here runs synchronously inside the click: an await before window.open would get it blocked as a pop-up.
    let w = outputWin.current && !outputWin.current.closed ? outputWin.current : null;
    if (!w && outputAlive) {
      // Open in a tab we have no handle to (e.g. typed by hand): a second one would play the sound twice.
      setOutputNote("focused");
      return;
    }
    let fresh = false;
    if (!w) {
      // window.open("", name) finds a stage tab this page opened before (also after a reload of this page) WITHOUT
      // reloading it — reloading would cut what is on air. If there is none, it opens a new blank tab.
      w = window.open("", OUTPUT_NAME);
      if (!w || w.closed) {
        setOutputNote("blocked");
        return;
      }
      try {
        fresh = w.location.href === "about:blank";
      } catch {
        fresh = true;
      }
      if (fresh) w.location.replace(new URL(OUTPUT_URL, window.location.href).href);
      outputWin.current = w;
    }
    w.focus();
    setOutputNote(fresh ? "opened" : "focused");
  };

  // The stage window is what Discord sees, so it has no visual controls of its own: V switches the background,
  // N moves to the next pattern.
  useEffect(() => {
    if (variant !== "output") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "KeyV") update({ visual: VISUAL_MODES[(VISUAL_MODES.indexOf(settingsRef.current.visual) + 1) % VISUAL_MODES.length] });
      if (e.code === "KeyN") update({ visualStep: settingsRef.current.visualStep + 1 });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [variant]);

  const update = (patch: Partial<HostSettings>) =>
    setSettings((s) => {
      const next = { ...s, ...patch };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });

  // Apply host settings to the local mixer
  useEffect(() => {
    const m = mixer.current;
    if (!m) return;
    m.master.gain.value = variant === "control" && outputAlive ? 0 : settings.volume / 100;
    m.voiceBus.gain.value = settings.voiceVol / 100;
    m.musicBus.gain.value = settings.musicVol / 100;
    // + : voice arrives late → hold the music back; − : music late → hold the voice back
    m.musicDelay.delayTime.value = Math.max(0, settings.syncMs) / 1000;
    m.voiceDelay.delayTime.value = Math.max(0, -settings.syncMs) / 1000;
  }, [settings, status, outputAlive, variant]);

  const refreshLive = (room: Room) =>
    setLive(
      [...room.remoteParticipants.values()]
        .filter((p) => p.identity.startsWith("performer:") && [...p.trackPublications.values()].some((pub) => pub.kind === Track.Kind.Audio))
        .map(parseMeta),
    );

  const onSubscribed = (track: RemoteTrack, pub: RemoteTrackPublication, identity: string, room: Room) => {
    const m = mixer.current;
    // Video is picked up by the on-air effect below.
    if (track.kind !== Track.Kind.Video && m) {
      // Chrome only feeds remote WebRTC audio into Web Audio while the stream also plays in a media
      // element. Use our OWN silent element, not track.attach(): LiveKit's startAudio() un-mutes every
      // attached element, which made each track play twice (once here, once through the mixer).
      const el = document.createElement("audio");
      el.srcObject = new MediaStream([track.mediaStreamTrack]);
      el.muted = true;
      el.volume = 0;
      el.autoplay = true;
      audioBox.current?.appendChild(el);
      void el.play().catch(() => {});
      const node = m.ctx.createMediaStreamSource(new MediaStream([track.mediaStreamTrack]));
      const isMusic = pub.trackName === "music" || pub.source === Track.Source.ScreenShareAudio;
      const bus = isMusic ? m.musicBus : m.voiceBus;
      if (identity === onAirRef.current) node.connect(bus);
      m.sources.set(pub.trackSid, { node, el, bus, identity });
    }
    refreshLive(room);
  };

  const onUnsubscribed = (track: RemoteTrack, pub: RemoteTrackPublication, room: Room) => {
    if (track.kind === Track.Kind.Video) {
      track.detach();
      setScreenTrack((cur) => (cur === track ? null : cur));
    } else {
      const s = mixer.current?.sources.get(pub.trackSid);
      if (s) {
        s.node.disconnect();
        (s.el as HTMLMediaElement).srcObject = null;
        s.el.remove();
        mixer.current?.sources.delete(pub.trackSid);
      }
    }
    refreshLive(room);
  };

  // Receive and mix only the performer on air. Switching cuts the old sound at once, before the server confirms.
  useEffect(() => {
    const room = roomRef.current;
    if (!room || status !== "connected") return;
    for (const s of mixer.current?.sources.values() ?? []) {
      if (s.identity === onAir) s.node.connect(s.bus); // connecting again is a no-op
      else s.node.disconnect();
    }
    let picture: RemoteTrack | null = null;
    for (const p of room.remoteParticipants.values()) {
      const wanted = p.identity === onAir;
      for (const pub of p.trackPublications.values()) {
        if (pub.isDesired !== wanted) pub.setSubscribed(wanted);
        if (wanted && pub.isSubscribed && pub.track?.kind === Track.Kind.Video) picture = pub.track;
      }
    }
    setScreenTrack(picture);
  }, [onAir, live, status]);

  // Another performer: drop the previous one's position and lyrics.
  useEffect(() => {
    pos.current = null;
    lyricsFor.current = null;
    setInfo(null);
    setLines(null);
  }, [onAir]);

  /** Releases the room, the audio graph and every per-track element (used by disconnect, errors and drops). */
  const teardown = async () => {
    const room = roomRef.current;
    roomRef.current = null;
    await room?.disconnect().catch(() => {});
    await mixer.current?.ctx.close().catch(() => {});
    mixer.current = null;
    if (audioBox.current) audioBox.current.innerHTML = "";
    setLive([]);
    setLines(null);
    setInfo(null);
    setScreenTrack(null);
    lyricsFor.current = null;
    pos.current = null;
  };

  const connect = async () => {
    setError(null);
    setStatus("connecting");
    let room: Room | null = null;
    try {
      const tok = await getHostLiveToken();
      if (!tok.ok) {
        setError(tok.error === "notConfigured" ? t.notConfigured : tok.error === "noEvent" ? t.noEvent : t.forbidden);
        setStatus("error");
        return;
      }
      mixer.current = buildMixer();
      await mixer.current.ctx.resume();
      const r = new Room({ adaptiveStream: false });
      room = r;
      r.on(RoomEvent.TrackSubscribed, (track, pub, p) => onSubscribed(track, pub, p.identity, r))
        .on(RoomEvent.TrackUnsubscribed, (track, pub) => onUnsubscribed(track, pub, r))
        .on(RoomEvent.ParticipantConnected, () => refreshLive(r))
        .on(RoomEvent.ParticipantDisconnected, (p) => {
          if (pos.current?.identity === p.identity) pos.current = null;
          refreshLive(r);
        })
        .on(RoomEvent.TrackPublished, () => refreshLive(r))
        .on(RoomEvent.TrackUnpublished, () => refreshLive(r))
        .on(RoomEvent.Disconnected, () => {
          // Dropped by the network/server (our own disconnect clears roomRef first): free the mixer too.
          if (roomRef.current !== r) return;
          void teardown();
          setError(t.stageLost);
          setStatus("idle");
        })
        .on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
          if (topic !== "pos" || !participant || participant.identity !== onAirRef.current) return;
          try {
            const m = JSON.parse(new TextDecoder().decode(payload));
            if (m.type !== "pos") return;
            pos.current = {
              performanceId: m.performanceId,
              identity: participant.identity,
              ms: m.ms,
              at: performance.now(),
              playing: !!m.playing,
              mode: m.mode === "singer" ? "singer" : "minus",
              videoHasLyrics: !!m.videoHasLyrics,
              trackMs: Number(m.trackMs) || 0,
              durationMs: Number(m.durationMs) || 0,
              latencyMs: typeof m.latencyMs === "number" ? m.latencyMs : null,
              visual:
                VISUAL_MODES.includes(m.visual?.mode) && Number.isInteger(m.visual.preset) && m.visual.preset >= 0
                  ? { mode: m.visual.mode as VisualMode, preset: m.visual.preset as number }
                  : null,
            };
          } catch {
            /* ignore */
          }
        });
      await r.connect(tok.url, tok.token, { autoSubscribe: false }); // only the performer on air, see the effect above
      await r.startAudio();
      roomRef.current = r;
      refreshLive(r);
      setStatus("connected");
    } catch (e) {
      // Don't leak a half-open room or a running AudioContext; a retry builds fresh ones.
      roomRef.current = room;
      await teardown();
      console.error(e);
      setError(t.stageFailed); // LiveKit's own messages are technical and English only
      setStatus("error");
    }
  };

  const disconnect = async () => {
    await teardown();
    setStatus("idle");
  };

  useEffect(
    () => () => {
      void roomRef.current?.disconnect();
      void mixer.current?.ctx.close().catch(() => {});
    },
    [],
  );

  // Meters, status line (4×/s) and lyrics loading
  useEffect(() => {
    if (status !== "connected") return;
    const buf = new Float32Array(1024);
    const level = (a: AnalyserNode) => {
      a.getFloatTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v));
      return Math.min(1, peak);
    };
    let raf = 0;
    let lastInfo = 0;
    const tick = () => {
      const m = mixer.current;
      if (m) {
        // Meters read --level (0…1) in CSS: a bar width or a VU needle angle, depending on the design.
        voiceBar.current?.style.setProperty("--level", level(m.voiceMeter).toFixed(3));
        musicBar.current?.style.setProperty("--level", level(m.musicMeter).toFixed(3));
      }
      const now = performance.now();
      if (now - lastInfo >= 250) {
        lastInfo = now;
        const p = pos.current;
        setInfo(p ? { ...p, playing: p.playing && now - p.at < STALE_MS } : null);
      }
      const id = pos.current?.performanceId;
      if (id && lyricsFor.current !== id) {
        lyricsFor.current = id;
        setLines(null);
        getStageLyrics(id)
          .then((l) => {
            if (lyricsFor.current === id) setLines(l);
          })
          .catch(() => {
            /* no lyrics: the stage falls back to the performer's screen */
          });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [status]);

  // Attach the performer's picture once both the track and the <video> element exist
  useEffect(() => {
    const el = videoRef.current;
    if (!screenTrack || !el) return;
    screenTrack.attach(el);
    void el.play().catch(() => {});
    return () => {
      screenTrack.detach(el);
    };
  }, [screenTrack, status]);

  // Lyric clock: last reported position, run forward only while playing and reports keep coming
  const getMs = useCallback(() => {
    const p = pos.current;
    if (!p) return -1;
    const since = performance.now() - p.at;
    const elapsed = p.playing && since < STALE_MS ? Math.min(since, 400) : 0;
    return p.ms + elapsed - settingsRef.current.lyricsDelay;
  }, []);

  const current = live.find((l) => l.identity === onAir);
  // Minus with lyrics burned into the video → our lyrics don't match it; show the performer's screen.
  const autoScreen = !!info && info.mode === "minus" && info.videoHasLyrics;
  const showScreen = hasScreen && (settings.view === "screen" || (settings.view === "auto" && (autoScreen || !lines?.length)));

  // While the singer is in full screen the stage shows their background; "no background" here still wins.
  const theirs = settings.visual === "off" ? null : (info?.visual ?? null);
  const visual = theirs?.mode ?? settings.visual;

  const stageVisual = (fill: boolean) => (
    <div
      className={cn(
        "stage-surface relative overflow-hidden bg-stage text-stage-text",
        fill ? "h-full w-full" : "rounded-lg border border-border",
        !showScreen && "bg-[image:var(--stage-backdrop)]",
      )}
    >
      {variant === "output" && visual !== "off" && mixer.current && (
        <StageVisualizer
          mode={visual}
          step={settings.visualStep}
          preset={theirs?.preset}
          ctx={mixer.current.ctx}
          input={mixer.current.visual}
          className="pointer-events-none absolute inset-0 h-full w-full opacity-85"
        />
      )}
      {fill && !showScreen && <div aria-hidden className="stage-shade" />}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={cn("relative w-full object-contain", fill ? "h-full" : "aspect-video", !showScreen && "hidden")}
      />
      {!showScreen &&
        (lines?.length ? (
          <div className={fill ? "lyrics-focus" : undefined}>
            <LyricsView lines={lines} getMs={getMs} labels={{ getReady: k.getReady, end: k.end }} className={fill ? undefined : "h-[60vh]"} />
          </div>
        ) : (
          <div className={cn("relative flex items-center justify-center px-6 text-center text-stage-text/70", fill ? "h-full text-xl" : "h-40 text-sm")}>
            {current ? (settings.view === "screen" ? t.noScreen : t.noLyrics) : live.length > 0 ? t.airNobody : t.waiting}
          </div>
        ))}
      {current && (
        <Caption
          performers={current.performers}
          song={current.song}
          label={t.nowSinging}
          big={fill}
          time={info ? `${mmss(info.trackMs)}${info.durationMs > 0 ? ` / ${mmss(info.durationMs)}` : ""}` : undefined}
        />
      )}
    </div>
  );

  if (variant === "output") {
    return (
      <div className="fixed inset-0 z-[100] bg-stage text-stage-text">
        {status === "connected" ? (
          stageVisual(true)
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-4 p-6">
            <Button size="lg" onClick={() => void connect()} disabled={status === "connecting"}>
              ▶ {status === "connecting" ? t.starting : t.startOutput}
            </Button>
            <p className="max-w-md text-center text-sm text-stage-text/80">{t.outputHint}</p>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
          </div>
        )}
        <div ref={audioBox} className="hidden" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          {status === "connected" ? (
            <Button variant="secondary" onClick={() => void disconnect()}>
              {t.disconnect}
            </Button>
          ) : (
            <Button onClick={() => void connect()} disabled={status === "connecting"}>
              <Icon name="headphones" />
              {status === "connecting" ? t.starting : t.listen}
            </Button>
          )}
          <Button variant="secondary" onClick={openOutput}>
            <Icon name="window" />
            {t.openOutput}
          </Button>
          {outputAlive && <Badge tone="success">{t.outputActive}</Badge>}
        </div>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {outputNote && (
          <p role="status" className="text-sm font-medium">
            {outputNote === "blocked" ? (
              <>
                {t.outputBlocked}{" "}
                <a href={OUTPUT_URL} target={OUTPUT_NAME} className="text-accent underline underline-offset-2">
                  {t.outputLink}
                </a>
              </>
            ) : outputNote === "focused" ? (
              t.outputFocused
            ) : (
              t.outputOpened
            )}
          </p>
        )}
        <p className="text-sm text-muted">{outputAlive ? t.outputActiveHint : t.hostHint}</p>
      </Card>

      {status === "connected" && (
        <div className="space-y-3">
          {current ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 font-semibold text-danger">
                <span aria-hidden className="size-2 animate-pulse rounded-full bg-danger motion-reduce:animate-none" /> {t.onAir}
              </span>
              <span className="font-semibold">{current.performers}</span>
              <span className="text-muted">{current.song}</span>
              {info && (
                <>
                  <Badge tone={info.mode === "singer" ? "success" : "accent"}>
                    {info.mode === "singer" ? t.modeSinger : info.videoHasLyrics ? t.modeMinusVideo : t.modeMinus}
                  </Badge>
                  <Badge>
                    <Icon name={info.playing ? "play" : "pause"} size={12} />
                    {info.playing ? t.playing : t.paused}
                  </Badge>
                  <span className="font-mono text-xs text-muted">
                    {mmss(info.trackMs)}
                    {info.durationMs > 0 && ` / ${mmss(info.durationMs)}`}
                  </span>
                </>
              )}
            </div>
          ) : (
            live.length === 0 && <Card className="text-center text-muted">{t.waiting}</Card>
          )}
          {live.length > 0 && (
            <AirPanel
              live={live}
              onAir={onAir}
              performingId={performingId}
              manual={isAirChoiceActive(airChoice, performingId)}
              t={t}
              onPick={(identity) => chooseAir({ identity, during: performingId, at: Date.now() })}
              onFollow={() => chooseAir(null)}
            />
          )}

          <HostMixer t={t} settings={settings} update={update} voiceRef={voiceBar} musicRef={musicBar} latencyMs={info?.latencyMs ?? null} />

          <div className="flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label={t.viewLabel} className="flex rounded-md border border-border p-0.5">
              {(
                [
                  ["auto", t.viewAuto],
                  ["lyrics", t.viewLyrics],
                  ["screen", t.viewScreen],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={settings.view === v}
                  onClick={() => update({ view: v })}
                  className={cn("h-8 rounded px-3 text-sm", settings.view === v ? "bg-accent text-inverse" : "text-muted hover:text-text")}
                >
                  {label}
                </button>
              ))}
            </div>
            {autoScreen && <span className="text-sm text-muted">{t.autoScreenNote}</span>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span id="visual-label" className="text-sm font-medium">
              {t.visualLabel}
            </span>
            <div role="radiogroup" aria-labelledby="visual-label" className="flex rounded-md border border-border p-0.5">
              {VISUAL_MODES.map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={settings.visual === v}
                  onClick={() => update({ visual: v })}
                  className={cn("h-8 rounded px-3 text-sm", settings.visual === v ? "bg-accent text-inverse" : "text-muted hover:text-text")}
                >
                  {v === "milkdrop" ? t.visualMilkdrop : v === "bars" ? t.visualBars : t.visualOff}
                </button>
              ))}
            </div>
            {settings.visual === "milkdrop" && (
              <Button size="sm" variant="secondary" onClick={() => update({ visualStep: settings.visualStep + 1 })}>
                {t.visualNext}
              </Button>
            )}
            <span className="text-sm text-muted">{theirs ? t.visualFollows : t.visualHint}</span>
          </div>

          {stageVisual(false)}
          {!showScreen && (
            <div className="max-w-sm">
              <Slider label={t.lyricsDelay} value={settings.lyricsDelay} min={-500} max={1500} step={25} suffix=" ms" onChange={(v) => update({ lyricsDelay: v })} />
            </div>
          )}
        </div>
      )}
      <div ref={audioBox} className="hidden" />
    </div>
  );
}

export function Caption({
  performers,
  song,
  label,
  big,
  time,
}: {
  performers: string;
  song: string;
  label: string;
  big: boolean;
  /** Elapsed / total, e.g. "01:42 / 03:55", when the performer reports it. */
  time?: string;
}) {
  return (
    <div className={cn("stage-caption pointer-events-none absolute inset-x-0 bottom-0", big ? "is-big px-6 pb-6 pt-24 sm:px-10 sm:pb-10" : "px-4 pb-4 pt-12 sm:px-5")}>
      <div className="stage-caption-plate lcd inline-block max-w-full">
        <p className={cn("stage-caption-label flex items-center gap-2 font-semibold", big ? "text-sm sm:text-base" : "text-xs")}>
          <LiveDot />
          {label}
          {time && (
            <span className="stage-caption-time lcd-num ml-auto pl-6 font-lcd font-normal tabular-nums" data-ghost={ghostOf(time)}>
              {time}
            </span>
          )}
        </p>
        <p className={cn("stage-caption-name lcd-name display-type break-words leading-[1.05]", big ? "text-4xl sm:text-6xl" : "text-xl sm:text-2xl")}>
          {performers}
        </p>
        {song && <p className={cn("stage-caption-song lcd-song mt-1", big ? "text-lg sm:text-2xl" : "text-sm sm:text-base")}>{song}</p>}
      </div>
    </div>
  );
}
