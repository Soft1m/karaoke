"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track, type RemoteParticipant, type RemoteTrack, type RemoteTrackPublication } from "livekit-client";
import { Badge, Button, Card, LiveDot, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { LyricLine } from "@/lib/domain/lyrics";
import { LyricsView } from "@/components/karaoke/lyrics-view";
import { Meter, Slider } from "@/components/live/go-live";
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
};
type View = "auto" | "lyrics" | "screen";
/** The host's own settings — independent of the performer's, remembered in this browser. */
type HostSettings = { volume: number; voiceVol: number; musicVol: number; syncMs: number; lyricsDelay: number; view: View };
type Mixer = {
  ctx: AudioContext;
  voiceBus: GainNode;
  musicBus: GainNode;
  voiceDelay: DelayNode;
  musicDelay: DelayNode;
  master: GainNode;
  voiceMeter: AnalyserNode;
  musicMeter: AnalyserNode;
  sources: Map<string, { node: MediaStreamAudioSourceNode; el: HTMLMediaElement }>;
};

const STORAGE_KEY = "karaoke.live.host.v2"; // v2: absolute settings (performer sends unmixed audio)
const DEFAULTS: HostSettings = { volume: 100, voiceVol: 100, musicVol: 80, syncMs: 80, lyricsDelay: 150, view: "auto" };
const STALE_MS = 1500;
const OUTPUT_CHANNEL = "karaoke-stage-output";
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
  return { ctx, voiceBus, musicBus, voiceDelay, musicDelay, master, voiceMeter, musicMeter, sources: new Map() };
}

/**
 * Host side: receives the performer's voice, music and stage picture and mixes them HERE with the
 * host's own settings. Share THIS tab with sound to Discord (Go Live) to broadcast the performance.
 */
export function HostStage({ t, k, variant = "control" }: { t: Dictionary["live"]; k: Dictionary["karaoke"]; variant?: "control" | "output" }) {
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

  useEffect(() => setSettings(loadSettings()), []);
  // Settings changed in another window (the control page drives the output window)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setSettings(loadSettings());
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

  const onSubscribed = (track: RemoteTrack, pub: RemoteTrackPublication, room: Room) => {
    const m = mixer.current;
    if (track.kind === Track.Kind.Video) {
      // The <video> may not be mounted yet (tracks arrive while connecting) — attached in an effect below.
      setScreenTrack(track);
    } else if (m) {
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
      node.connect(isMusic ? m.musicBus : m.voiceBus);
      m.sources.set(pub.trackSid, { node, el });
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

  const connect = async () => {
    setError(null);
    setStatus("connecting");
    try {
      const tok = await getHostLiveToken();
      if (!tok.ok) throw new Error(tok.error === "notConfigured" ? t.notConfigured : tok.error === "noEvent" ? t.noEvent : t.forbidden);
      mixer.current = buildMixer();
      await mixer.current.ctx.resume();
      const room = new Room({ adaptiveStream: false });
      room
        .on(RoomEvent.TrackSubscribed, (track, pub) => onSubscribed(track, pub, room))
        .on(RoomEvent.TrackUnsubscribed, (track, pub) => onUnsubscribed(track, pub, room))
        .on(RoomEvent.ParticipantConnected, () => refreshLive(room))
        .on(RoomEvent.ParticipantDisconnected, (p) => {
          if (pos.current?.identity === p.identity) pos.current = null;
          refreshLive(room);
        })
        .on(RoomEvent.TrackPublished, () => refreshLive(room))
        .on(RoomEvent.Disconnected, () => setStatus("idle"))
        .on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
          if (topic !== "pos" || !participant) return;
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
            };
          } catch {
            /* ignore */
          }
        });
      await room.connect(tok.url, tok.token);
      await room.startAudio();
      roomRef.current = room;
      refreshLive(room);
      setStatus("connected");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("error");
    }
  };

  const disconnect = async () => {
    await roomRef.current?.disconnect();
    roomRef.current = null;
    await mixer.current?.ctx.close().catch(() => {});
    mixer.current = null;
    if (audioBox.current) audioBox.current.innerHTML = "";
    setLive([]);
    setLines(null);
    setInfo(null);
    setScreenTrack(null);
    lyricsFor.current = null;
    pos.current = null;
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
        if (voiceBar.current) voiceBar.current.style.width = `${level(m.voiceMeter) * 100}%`;
        if (musicBar.current) musicBar.current.style.width = `${level(m.musicMeter) * 100}%`;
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
        getStageLyrics(id).then((l) => {
          if (lyricsFor.current === id) setLines(l);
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

  const current = live.find((l) => l.identity === info?.identity) ?? live[0];
  // Minus with lyrics burned into the video → our lyrics don't match it; show the performer's screen.
  const autoScreen = !!info && info.mode === "minus" && info.videoHasLyrics;
  const showScreen = hasScreen && (settings.view === "screen" || (settings.view === "auto" && (autoScreen || !lines?.length)));

  const stageVisual = (fill: boolean) => (
    <div
      className={cn(
        "stage-surface relative overflow-hidden bg-stage text-stage-text",
        fill ? "h-full w-full" : "rounded-lg border border-border",
        !showScreen && "bg-[image:var(--stage-backdrop)]",
      )}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={cn("w-full object-contain", fill ? "h-full" : "aspect-video", !showScreen && "hidden")}
      />
      {!showScreen &&
        (lines?.length ? (
          <LyricsView
            lines={lines}
            getMs={getMs}
            labels={{ getReady: k.getReady, end: k.end }}
            className={fill ? (current ? "h-[calc(100%-8rem)] sm:h-[calc(100%-11rem)]" : "h-full") : "h-[60vh]"}
          />
        ) : (
          <div className={cn("flex items-center justify-center px-6 text-center text-stage-text/70", fill ? "h-full text-xl" : "h-40 text-sm")}>
            {current ? (settings.view === "screen" ? t.noScreen : t.noLyrics) : t.waiting}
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
            <p className="max-w-md text-center text-sm text-muted">{t.outputHint}</p>
            {error && <p className="text-sm text-danger">{error}</p>}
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
              🎧 {status === "connecting" ? t.starting : t.listen}
            </Button>
          )}
          <Button
            variant="secondary"
            onClick={() => window.open("/admin/stage/output", "karaoke-stage-output", "popup=yes,width=1280,height=760")}
          >
            🪟 {t.openOutput}
          </Button>
          {outputAlive && <Badge tone="success">{t.outputActive}</Badge>}
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <p className="text-sm text-muted">{outputAlive ? t.outputActiveHint : t.hostHint}</p>
      </Card>

      {status === "connected" && (
        <div className="space-y-3">
          {current ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 font-semibold text-danger">
                <span className="size-2 animate-pulse rounded-full bg-danger" /> {t.onAir}
              </span>
              <span className="font-semibold">{current.performers}</span>
              <span className="text-muted">{current.song}</span>
              {info && (
                <>
                  <Badge tone={info.mode === "singer" ? "success" : "accent"}>
                    {info.mode === "singer" ? t.modeSinger : info.videoHasLyrics ? t.modeMinusVideo : t.modeMinus}
                  </Badge>
                  <Badge>{info.playing ? `▶ ${t.playing}` : `⏸ ${t.paused}`}</Badge>
                  <span className="font-mono text-xs text-muted">
                    {mmss(info.trackMs)}
                    {info.durationMs > 0 && ` / ${mmss(info.durationMs)}`}
                  </span>
                </>
              )}
              {live.length > 1 && <span className="text-xs text-warning">{t.multipleLive.replace("{n}", String(live.length))}</span>}
            </div>
          ) : (
            <Card className="text-center text-muted">{t.waiting}</Card>
          )}

          <Card className="space-y-3">
            <div>
              <h3 className="font-semibold">{t.hostMixTitle}</h3>
              <p className="text-xs text-muted">{t.hostMixHint}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Meter label={t.micLevel} barRef={voiceBar} />
              <Meter label={t.musicLevel} barRef={musicBar} />
              <Slider label={t.micVolume} value={settings.voiceVol} min={0} max={400} step={10} suffix="%" onChange={(v) => update({ voiceVol: v })} />
              <Slider label={t.trackVolume} value={settings.musicVol} min={0} max={300} step={5} suffix="%" onChange={(v) => update({ musicVol: v })} />
              <Slider label={t.hostSync} value={settings.syncMs} min={-300} max={500} step={10} suffix=" ms" onChange={(v) => update({ syncMs: v })} />
              <Slider label={t.masterVolume} value={settings.volume} min={0} max={150} step={5} suffix="%" onChange={(v) => update({ volume: v })} />
            </div>
            <p className="text-xs text-muted">{t.hostSyncHint}</p>
            {info?.latencyMs != null && info.latencyMs !== settings.syncMs && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-muted">{t.latencyHint.replace("{ms}", String(info.latencyMs))}</span>
                <Button size="sm" variant="secondary" onClick={() => update({ syncMs: info.latencyMs! })}>
                  {t.applyLatency}
                </Button>
              </div>
            )}
          </Card>

          <div className="flex flex-wrap items-center gap-2">
            <div role="radiogroup" className="flex rounded-md border border-border p-0.5">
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
            {autoScreen && <span className="text-xs text-muted">{t.autoScreenNote}</span>}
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
          {time && <span className="stage-caption-time ml-auto pl-6 font-lcd font-normal tabular-nums">{time}</span>}
        </p>
        <p className={cn("stage-caption-name lcd-name display-type break-words leading-[1.05]", big ? "text-4xl sm:text-6xl" : "text-xl sm:text-2xl")}>
          {performers}
        </p>
        {song && <p className={cn("stage-caption-song lcd-song mt-1", big ? "text-lg sm:text-2xl" : "text-sm sm:text-base")}>{song}</p>}
      </div>
    </div>
  );
}
