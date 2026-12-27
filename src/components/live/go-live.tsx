"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { LocalTrackPublication, Room } from "livekit-client";
import { Button, Icon, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import { getPerformerLiveToken } from "@/app/live-actions";
import { canGoLive, isPerformanceOver, type LiveStatus } from "@/lib/domain/live";
import type { createNoiseGate } from "./noise-gate";
import { useLiveStatus } from "./use-live-status";
import { attachKrisp, krispSupported, type Krisp } from "./krisp";
import {
  MIC_DEFAULTS,
  NOISE_MODES,
  buildVoiceChain,
  checkConstraints,
  limiter,
  loadMic,
  micConstraints,
  peakLevel,
  saveMic,
  withoutKrisp,
  type MicSettings,
  type NoiseMode,
} from "./voice-chain";
import { LevelBar, VuMeter } from "@/components/player/controls";
import type { VisualMode } from "@/components/stage/visualizer";

type Status = "idle" | "starting" | "live" | "error";
type Gate = Awaited<ReturnType<typeof createNoiseGate>>;
type Rig = {
  room: Room;
  ctx: AudioContext;
  streams: MediaStream[];
  latencyMs: number;
  /** Full screen changes the size of what is captured, so the scale is checked again while on air. */
  fitPicture: () => void;
  micTrack: MediaStreamTrack;
  /** The constraints the mic was opened with, to tell whether a new setting needs opening it again. */
  opened: string;
  gate: Gate;
  voiceMeter: AnalyserNode;
  musicMeter: AnalyserNode;
  /** Feeds the voice chain from Krisp's cleaned mic (or the raw mic again with null). */
  useInput: (track: MediaStreamTrack | null) => void;
  /** Krisp, while it is on. */
  krisp: Krisp | null;
};

const RAW_AUDIO = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

/** A failure with a message that is already translated for the performer. */
class LiveError extends Error {}

/** How loud singers hear themselves in the sound check (%). Headphones only: it never changes what goes on air. */
const MONITOR_KEY = "karaoke.live.monitor.v1";
const MONITOR_MIN = 50;
const MONITOR_MAX = 300;

const SEND_WIDTH = 1280;

/**
 * Sends the captured picture at no more than SEND_WIDTH. The capture itself keeps the tab's own size: Chrome draws its
 * blue capture outline at the size of the captured frame, so asking for 1280×720 left a box in the corner of the screen.
 */
function capPicture(sender: RTCRtpSender | undefined, track: MediaStreamTrack) {
  const width = track.getSettings().width;
  if (!sender || !width) return;
  const by = Math.max(1, width / SEND_WIDTH);
  const params = sender.getParameters();
  const enc = params.encodings?.[0];
  if (!enc || Math.abs((enc.scaleResolutionDownBy ?? 1) - by) < 0.05) return;
  enc.scaleResolutionDownBy = by;
  sender.setParameters(params).catch(() => {});
}

/** What the performer's screen reports to the host every 250 ms. */
export type StageState = {
  lyricMs: number;
  playing: boolean;
  mode: "singer" | "minus";
  videoHasLyrics: boolean; trackMs: number; durationMs: number;
  /** The background behind the singer's full screen, so the stage window can show the same one. */
  visual?: { mode: VisualMode; preset: number };
};

/**
 * Performer side of the live stage.
 * Captures this tab (the karaoke track + what's on screen) and the microphone and publishes
 * three tracks: voice, music and the stage picture. Voice and music are captured on the same
 * audio clock and are sent unmixed, so the host mixes them with their own absolute settings.
 */
export function GoLive({
  performanceId,
  initialStatus,
  getState,
  getCropElement,
  onLive,
  onAudio,
  t,
}: {
  performanceId: string;
  initialStatus: LiveStatus;
  getState: () => StageState;
  /** The part of the page to show to the host (video + lyrics). */
  getCropElement?: () => HTMLElement | null;
  /** Called once the broadcast is on air. */
  onLive?: () => void;
  /** Voice and music together while on air (for the full-screen background); null when the broadcast ends. */
  onAudio?: (source: { ctx: AudioContext; input: AudioNode } | null) => void;
  t: Dictionary["live"];
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const turn = useLiveStatus(performanceId, initialStatus);
  const allowed = canGoLive(turn);
  const over = isPerformanceOver(turn);
  const rig = useRef<Rig | null>(null);
  /** Shuts the sound check down (mic, "hear myself", recording) at once. */
  const releaseCheck = useRef<(() => void) | null>(null);
  const [mic, setMic] = useState<MicSettings>(MIC_DEFAULTS);
  // Async work (Krisp starting, its watchdog) reads the latest settings from here, not from a stale render.
  const micRef = useRef(mic);
  const [gateOpen, setGateOpen] = useState(false);
  /** Why the noise suppression changed by itself (Krisp unsupported / failed / stopped). */
  const [noiseNote, setNoiseNote] = useState<string | null>(null);
  const [krispStarting, setKrispStarting] = useState(false);
  useEffect(() => {
    const saved = loadMic();
    micRef.current = saved;
    setMic(saved);
  }, []);
  // Set on unmount: a start() still in flight must tear itself down instead of leaving the mic/tab capture on.
  const unmounted = useRef(false);

  const updateMic = (patch: Partial<MicSettings>) => {
    const next = { ...micRef.current, ...patch };
    micRef.current = next;
    setMic(next);
    saveMic(next); // the sound check and the next broadcast use the same settings
    if (patch.noise !== undefined) setNoiseNote(null);
    const r = rig.current;
    if (r) {
      if (patch.gate !== undefined) r.gate.setEnabled(next.gate);
      if (patch.gateDb !== undefined) r.gate.setThreshold(next.gateDb);
      if (patch.noise !== undefined) switchNoise(next.noise);
    } else if (patch.noise === "krisp") {
      // Not on air: just check now that this browser can run Krisp (this is what loads its code).
      void krispSupported().then((ok) => {
        if (!ok && !unmounted.current && micRef.current.noise === "krisp") fallBack(t.krispUnsupported);
      });
    }
  };
  /** Krisp can't run: Standard instead, with a note that says why. Never touches the broadcast itself. */
  const fallBack = (note: string) => {
    updateMic({ noise: "standard" });
    setNoiseNote(note);
  };
  const fallBackRef = useRef(fallBack);
  fallBackRef.current = fallBack;

  // Noise suppression changes on air run one at a time (Krisp takes a moment to start); only the latest choice counts.
  const noiseGen = useRef(0);
  const noiseQueue = useRef<Promise<void>>(Promise.resolve());
  const switchNoise = (mode: NoiseMode) => {
    const gen = ++noiseGen.current;
    noiseQueue.current = noiseQueue.current.then(() => runNoise(gen, mode)).catch((e) => console.error(e));
  };
  const runNoise = async (gen: number, mode: NoiseMode) => {
    const r = rig.current;
    if (!r || gen !== noiseGen.current) return; // off air, or a newer choice is queued
    if (r.krisp) {
      const k = r.krisp;
      r.krisp = null;
      r.useInput(r.micTrack);
      await k.destroy();
    }
    if (mode !== "krisp") {
      await reopenMic(r, mode);
      return;
    }
    setKrispStarting(true);
    await krispSupported(); // loads the filter's code first, so the mic is without the browser filter only briefly
    if (rig.current !== r || gen !== noiseGen.current || !(await reopenMic(r, mode))) {
      if (!unmounted.current) setKrispStarting(false);
      return;
    }
    const k = await attachKrisp(r.ctx, r.micTrack, r.room);
    if (!unmounted.current) setKrispStarting(false);
    if (rig.current !== r || gen !== noiseGen.current) {
      await k?.destroy(); // the next queued change sets the mic up again
      return;
    }
    if (!k) {
      fallBack(t.krispFailed);
      return;
    }
    r.krisp = k;
    r.useInput(k.track);
  };

  /**
   * The browser applies its mic processing only when the microphone is opened (Chrome ignores applyConstraints for it),
   * so a new setting on air means a new track. The old one is released first: while it is open, Chrome hands back the
   * same source with the old processing. The voice drops out for a moment; the music and the picture don't.
   */
  const reopenMic = async (r: Rig, mode: NoiseMode): Promise<boolean> => {
    const audio = micConstraints(mode);
    const wanted = JSON.stringify(audio);
    if (wanted === r.opened) return true;
    const previous = r.opened;
    r.micTrack.stop();
    let opened = wanted;
    let stream = await navigator.mediaDevices.getUserMedia({ audio }).catch((e) => void console.error(e));
    if (!stream) {
      opened = previous; // better the old setting than no voice
      stream = await navigator.mediaDevices.getUserMedia({ audio: JSON.parse(previous) as MediaTrackConstraints }).catch((e) => void console.error(e));
    }
    if (rig.current !== r) {
      stream?.getTracks().forEach((tr) => tr.stop());
      return false;
    }
    if (!stream) {
      r.opened = "";
      setNoiseNote(t.micLost);
      return false;
    }
    r.streams.push(stream);
    r.micTrack = stream.getAudioTracks()[0];
    r.opened = opened;
    r.useInput(r.micTrack);
    if (opened !== wanted) setNoiseNote(t.noiseSwitchFailed);
    return opened === wanted;
  };

  const voiceBar = useRef<HTMLDivElement>(null);
  const musicBar = useRef<HTMLDivElement>(null);
  const getStateRef = useRef(getState);
  getStateRef.current = getState;

  const stop = async () => {
    const r = rig.current;
    rig.current = null;
    if (!r) return;
    noiseGen.current++; // a Krisp start still in flight cleans itself up
    setKrispStarting(false);
    const k = r.krisp;
    r.krisp = null;
    onAudio?.(null); // before the audio graph closes
    await k?.destroy();
    await r.room.disconnect().catch(() => {});
    r.streams.forEach((s) => s.getTracks().forEach((tr) => tr.stop()));
    await r.ctx.close().catch(() => {});
    setStatus("idle");
  };

  const start = async () => {
    setError(null);
    // Phones, Safari and Firefox can't capture a tab with its sound: say so instead of a raw browser error.
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError(t.unsupported);
      setStatus("error");
      return;
    }
    // Before anything is captured: the tab's sound is the karaoke track, so nothing of the check may still be playing.
    releaseCheck.current?.();
    setStatus("starting");
    const streams: MediaStream[] = [];
    let ctx: AudioContext | null = null;
    let room: Room | null = null;
    try {
      const tok = await getPerformerLiveToken(performanceId);
      if (!tok.ok) throw new LiveError(tok.error === "notConfigured" ? t.notConfigured : tok.error === "notYourTurn" ? t.notYourTurn : t.forbidden);

      // 1) This tab: its sound is the karaoke track, its picture is what the host may show. Chrome/Edge desktop.
      const tab = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 24, max: 30 } },
        audio: { ...RAW_AUDIO, suppressLocalAudioPlayback: false },
        preferCurrentTab: true,
        selfBrowserSurface: "include",
        systemAudio: "exclude",
        surfaceSwitching: "exclude",
        monitorTypeSurfaces: "exclude",
      } as DisplayMediaStreamOptions);
      streams.push(tab);
      if (tab.getAudioTracks().length === 0) throw new LiveError(t.noTabAudio);
      const video = tab.getVideoTracks()[0];
      // Show only the stage (video + lyrics), not the whole page — Region Capture, Chrome only.
      try {
        const el = getCropElement?.();
        const CT = (window as unknown as { CropTarget?: { fromElement(e: Element): Promise<unknown> } }).CropTarget;
        if (el && CT && video && "cropTo" in video) await (video as unknown as { cropTo(c: unknown): Promise<void> }).cropTo(await CT.fromElement(el));
      } catch {
        /* whole tab is fine too */
      }
      if (video) video.contentHint = "detail";

      // 2) Microphone, with the browser processing the performer chose (Krisp is added once the room is connected).
      const ms = loadMic();
      const micAudio = micConstraints(withoutKrisp(ms.noise));
      const mic = await navigator.mediaDevices.getUserMedia({ audio: micAudio });
      streams.push(mic);

      // 3) Two chains on one AudioContext (one clock). No volumes or delays are applied here —
      //    the host mixes with their own absolute settings.
      //    voice: mono → noise gate → gentle compressor → fixed makeup → limiter → voice track
      //    music: as captured → music track
      ctx = new AudioContext({ latencyHint: "interactive" });
      await ctx.resume();
      // The singer hears the track after the output latency and their voice reaches us after the input
      // latency; the host can use this as a hint for their voice ↔ music sync.
      const latencyMs = Math.round(((ctx.outputLatency || 0.02) + (ctx.baseLatency || 0.01)) * 1000 + 40);

      //    (the voice chain is shared with the sound check, so the singer hears there what goes on air)
      const voiceOut = ctx.createMediaStreamDestination();
      const { output: voiceProcessed, meter: voiceMeter, gate, useInput } = await buildVoiceChain(ctx, mic, ms, setGateOpen);
      voiceProcessed.connect(voiceOut);

      const musicOut = ctx.createMediaStreamDestination();
      musicOut.channelCount = 2;
      const musicMeter = ctx.createAnalyser();
      const musicSrc = ctx.createMediaStreamSource(new MediaStream(tab.getAudioTracks()));
      musicSrc.connect(musicOut);
      musicSrc.connect(musicMeter);
      // Not published: only what moves the singer's own background.
      const picture = ctx.createGain();
      voiceProcessed.connect(picture);
      musicSrc.connect(picture);

      // 4) Publish voice, music and the picture
      const { AudioPresets, Room, RoomEvent, Track } = await import("livekit-client");
      room = new Room({ adaptiveStream: false, dynacast: false });
      await room.connect(tok.url, tok.token, { autoSubscribe: false });
      const lp = room.localParticipant;
      await lp.publishTrack(voiceOut.stream.getAudioTracks()[0], {
        name: "voice",
        source: Track.Source.Microphone,
        audioPreset: AudioPresets.music,
        dtx: false,
        red: true,
      });
      await lp.publishTrack(musicOut.stream.getAudioTracks()[0], {
        name: "music",
        source: Track.Source.ScreenShareAudio,
        audioPreset: AudioPresets.musicHighQualityStereo,
        forceStereo: true,
        dtx: false,
        red: true,
      });
      let picturePub: LocalTrackPublication | null = null;
      if (video) {
        picturePub = await lp.publishTrack(video, {
          name: "stage",
          source: Track.Source.ScreenShare,
          simulcast: false,
          videoEncoding: { maxBitrate: 1_500_000, maxFramerate: 24 },
        });
        video.addEventListener("ended", () => void stop());
        capPicture(picturePub.track?.sender, video);
      }

      rig.current = { room, ctx, streams, latencyMs, voiceMeter, musicMeter, micTrack: mic.getAudioTracks()[0], opened: JSON.stringify(micAudio), gate, useInput, krisp: null, fitPicture: () => { if (video) capPicture(picturePub?.track?.sender, video); } };
      // A dropped connection (network, server) must not leave the screen saying "on air".
      const liveRoom = room;
      liveRoom.on(RoomEvent.Disconnected, () => {
        // stop() clears the rig first, so this runs only when the connection dropped by itself.
        if (rig.current?.room === liveRoom) void stop().then(() => setError(t.connectionLost));
      });
      if (unmounted.current) {
        void stop();
        return;
      }
      setStatus("live");
      onAudio?.({ ctx, input: picture });
      onLive?.();
      // Krisp needs the connected room, so it starts now, in the background: the broadcast is already on.
      if (micRef.current.noise === "krisp") switchNoise("krisp");
    } catch (e) {
      // Release everything acquired so far: capture, the audio graph and a half-open room.
      streams.forEach((st) => st.getTracks().forEach((tr) => tr.stop()));
      void room?.disconnect().catch(() => {});
      void ctx?.close().catch(() => {});
      if (unmounted.current) return;
      const name = e instanceof Error ? e.name : "";
      if (!(e instanceof LiveError)) console.error(e);
      setError(
        e instanceof LiveError ? e.message : name === "NotAllowedError" ? t.permissionDenied : name === "NotFoundError" ? t.noMicrophone : t.startFailed,
      );
      setStatus("error");
    }
  };

  // Meters + stage state for the host
  useEffect(() => {
    if (status !== "live") return;
    const buf = new Float32Array(1024);
    const level = (a: AnalyserNode) => peakLevel(a, buf);
    let raf = 0;
    const draw = () => {
      const r = rig.current;
      if (r) {
        // Meters read --level (0…1) in CSS: a bar width or a VU needle angle, depending on the design.
        voiceBar.current?.style.setProperty("--level", level(r.voiceMeter).toFixed(3));
        musicBar.current?.style.setProperty("--level", level(r.musicMeter).toFixed(3));
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    const enc = new TextEncoder();
    const id = setInterval(() => {
      const r = rig.current;
      if (!r) return;
      let st: StageState = { lyricMs: 0, playing: false, mode: "minus", videoHasLyrics: false, trackMs: 0, durationMs: 0 };
      try {
        st = getStateRef.current();
      } catch {
        /* player not ready */
      }
      const payload = enc.encode(
        JSON.stringify({
          type: "pos",
          performanceId,
          ms: Math.round(st.lyricMs),
          playing: st.playing,
          mode: st.mode,
          videoHasLyrics: st.videoHasLyrics,
          trackMs: Math.round(st.trackMs),
          durationMs: Math.round(st.durationMs),
          latencyMs: r.latencyMs,
          visual: st.visual,
        }),
      );
      r.room.localParticipant.publishData(payload, { reliable: false, topic: "pos" }).catch(() => {});
    }, 250);
    // Krisp switches itself off when it can't report usage or is overloaded; the mic would then go out with no
    // noise suppression at all, so Standard takes over and the performer is told.
    const watch = setInterval(() => {
      rig.current?.fitPicture();
    }, 1000);
    const watchNoise = setInterval(() => {
      const k = rig.current?.krisp;
      if (k && !k.isActive() && micRef.current.noise === "krisp") fallBackRef.current(t.krispStopped);
    }, 3000);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(id);
      clearInterval(watch);
      clearInterval(watchNoise);
    };
  }, [status, performanceId, t]);

  useEffect(() => {
    unmounted.current = false;
    // The broadcast code is big and only needed on air: fetch it in the background, after the page is usable.
    void import("livekit-client").catch(() => {});
    return () => {
      unmounted.current = true;
      void stop();
    };
  }, []);

  return (
    <section
      className={cn(
        "recorder golive space-y-3 rounded-lg border p-4 text-sm sm:p-5",
        status === "live" ? "border-danger/60 bg-danger/5" : "border-border bg-surface",
      )}
    >
      {status === "live" ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-2 text-base font-semibold text-danger">
            <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-danger motion-reduce:animate-none" /> {t.onAir}
          </span>
          <Button variant="secondary" className="ml-auto" onClick={() => void stop()}>
            {t.stop}
          </Button>
        </div>
      ) : (
        // The key and its one-line description side by side; on phones the description goes under the key.
        <div className="golive-head grid items-center gap-x-4 gap-y-2 sm:grid-cols-[auto_minmax(0,1fr)]">
          <Button onClick={() => void start()} disabled={status === "starting" || !allowed} aria-describedby="golive-hint" className="max-sm:w-full">
            <Icon name="mic" />
            {status === "starting" ? t.starting : t.goLive}
          </Button>
          {/* aria-live: the key unlocks by itself when the queue moves */}
          <p id="golive-hint" aria-live="polite" className="golive-hint text-sm text-muted">
            {allowed || status === "starting" ? t.hint : over ? t.performanceOver : t.notYourTurn}
          </p>
        </div>
      )}
      {status === "live" && over && (
        <p role="status" className="text-sm font-medium text-warning">
          {t.stopAfterTurn}
        </p>
      )}
      {error && (
        <p role="alert" className="golive-error rounded-md border border-danger/40 bg-danger/5 px-3 py-2 text-sm font-medium text-danger">
          {error}
        </p>
      )}
      {/* Gone while connecting and on air: unmounting releases its mic, audio and recording before the broadcast takes the mic. */}
      {(status === "idle" || status === "error") && (
        <SoundCheck mic={mic} onMic={updateMic} noiseNote={noiseNote} gateOpen={gateOpen} setGateOpen={setGateOpen} releaseRef={releaseCheck} t={t} />
      )}
      {status !== "live" && (
        <details className="golive-help text-sm">
          <summary className="cursor-pointer font-semibold text-muted hover:text-text">{t.howTo}</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
            <li>{t.step1}</li>
            <li>{t.step2}</li>
            <li>{t.step3}</li>
          </ol>
        </details>
      )}
      {status === "live" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <LevelMeter label={t.micLevel} icon="micSolid" t={t} meterRef={voiceBar} />
          <LevelMeter label={t.musicLevel} icon="noteSolid" t={t} meterRef={musicBar} />
          {/* Folded away on air: an open panel would push the lyrics off the screen, and the host only gets what is visible. */}
          <details className="golive-help text-sm sm:col-span-2" open={noiseNote ? true : undefined}>
            <summary className="min-h-11 cursor-pointer py-3 font-semibold text-muted hover:text-text">{t.micSettings}</summary>
            <div className="mt-2">
              <MicControls mic={mic} onMic={updateMic} noiseNote={noiseNote} krispStarting={krispStarting} gateOpen={gateOpen} t={t} />
            </div>
          </details>
          <p className="text-sm text-muted sm:col-span-2">{t.hostMixes}</p>
        </div>
      )}
    </section>
  );
}

/**
 * Noise suppression (off / standard / Krisp) like Discord's: native radio buttons, so arrow keys and screen readers
 * work as usual, drawn as one row of 44px keys. `children` go under the hint (status notes).
 */
export function NoiseSwitch({
  value,
  onChange,
  t,
  children,
}: {
  value: NoiseMode;
  onChange: (mode: NoiseMode) => void;
  t: Dictionary["live"];
  children?: React.ReactNode;
}) {
  const id = useId();
  const labels: Record<NoiseMode, string> = { off: t.noiseOff, standard: t.noiseStandard, krisp: t.noiseKrisp };
  return (
    <fieldset className="noise-switch space-y-1.5" aria-describedby={`${id}-hint`}>
      <legend className="mb-1.5 text-sm font-semibold">{t.noiseLabel}</legend>
      <div className="hw-segment grid grid-cols-3 gap-0.5 rounded-md border border-border p-0.5">
        {NOISE_MODES.map((m) => (
          <label
            key={m}
            className={cn(
              "flex min-h-11 cursor-pointer items-center justify-center rounded px-1.5 text-center text-sm leading-tight font-semibold transition-colors",
              "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-[-2px] has-[:focus-visible]:outline-accent",
              value === m ? "bg-accent text-inverse" : "text-muted hover:text-text",
            )}
          >
            <input type="radio" name={id} value={m} checked={value === m} onChange={() => onChange(m)} className="sr-only" />
            {labels[m]}
          </label>
        ))}
      </div>
      <p id={`${id}-hint`} className="golive-hint text-sm text-muted">
        {t.noiseHint}
      </p>
      {children}
    </fieldset>
  );
}

/** Noise suppression, the noise gate with its live state and threshold: the same controls in the sound check and on air. */
function MicControls({
  mic,
  onMic,
  noiseNote,
  krispStarting = false,
  inCheck = false,
  gateOpen,
  t,
}: {
  mic: MicSettings;
  onMic: (patch: Partial<MicSettings>) => void;
  noiseNote: string | null;
  krispStarting?: boolean;
  /** In the sound check Krisp can't run (it needs the LiveKit room): Standard is used there. */
  inCheck?: boolean;
  gateOpen: boolean;
  t: Dictionary["live"];
}) {
  return (
    <div className="space-y-2 sm:col-span-2">
      <NoiseSwitch value={mic.noise} onChange={(noise) => onMic({ noise })} t={t}>
        {/* role=status: these appear by themselves (Krisp starting, or Standard taking over) and must be announced */}
        <div role="status" className="space-y-1.5">
          {noiseNote && <p className="noise-note rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-sm font-medium text-warning">{noiseNote}</p>}
          {!noiseNote && krispStarting && <p className="text-sm font-medium text-muted">{t.krispStarting}</p>}
          {!noiseNote && inCheck && mic.noise === "krisp" && <p className="text-sm font-medium">{t.krispCheckNote}</p>}
        </div>
      </NoiseSwitch>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 shrink-0 accent-[var(--color-accent)]" checked={mic.gate} onChange={(e) => onMic({ gate: e.target.checked })} />
        {t.noiseGate}
        {mic.gate && (
          <span className={cn("ml-1 rounded px-1.5 text-sm", gateOpen ? "bg-success/15 text-success" : "bg-border text-muted")}>
            {gateOpen ? t.gateOpen : t.gateClosed}
          </span>
        )}
      </label>
      {mic.gate && <Slider label={t.gateThreshold} value={mic.gateDb} min={-70} max={-20} step={1} suffix=" dB" onChange={(v) => onMic({ gateDb: v })} />}
      <p className="text-sm text-muted">{t.gateHint}</p>
    </div>
  );
}

type Check = {
  ctx: AudioContext;
  stream: MediaStream;
  gate: Gate;
  meter: AnalyserNode;
  /** Processed voice → the singer's own headphones; silent unless "hear myself" is on. */
  monitor: GainNode;
  /** Processed voice for the 10-second recording. */
  recOut: MediaStreamAudioDestinationNode;
  /** The browser processing the mic was last opened with, as JSON. */
  opened: string;
  useInput: (track: MediaStreamTrack) => void;
  /** Re-opening the mic runs one at a time. */
  queue: Promise<void>;
};
const CLIP_SECONDS = 10;

/**
 * Sound check: opens the microphone with exactly the processing that goes on air, but never connects to the stage
 * and sends nothing anywhere. The singer sees the level and the gate, can hear themselves live (headphones) and
 * record a short clip to play back. Allowed at any time — also while waiting in the queue — because nothing is broadcast.
 * Settings changed here are saved and used by the next broadcast.
 */
function SoundCheck({
  mic,
  onMic,
  noiseNote,
  gateOpen,
  setGateOpen,
  releaseRef,
  t,
}: {
  mic: MicSettings;
  onMic: (patch: Partial<MicSettings>) => void;
  noiseNote: string | null;
  gateOpen: boolean;
  setGateOpen: (open: boolean) => void;
  releaseRef: React.RefObject<(() => void) | null>;
  t: Dictionary["live"];
}) {
  const [state, setState] = useState<"off" | "starting" | "on">("off");
  const [error, setError] = useState<string | null>(null);
  const [listen, setListen] = useState(false);
  const [monitorPct, setMonitorPct] = useState(100);
  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem(MONITOR_KEY));
      if (saved >= MONITOR_MIN && saved <= MONITOR_MAX) setMonitorPct(saved);
    } catch {
      /* storage unavailable */
    }
  }, []);
  const changeMonitor = (v: number) => {
    setMonitorPct(v);
    try {
      window.localStorage.setItem(MONITOR_KEY, String(v));
    } catch {
      /* storage unavailable */
    }
  };
  const [recLeft, setRecLeft] = useState<number | null>(null);
  const [clip, setClip] = useState<string | null>(null);
  const rig = useRef<Check | null>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  const recorder = useRef<{ mr: MediaRecorder; discard: boolean; timers: number[] } | null>(null);
  const clipUrl = useRef<string | null>(null);
  const unmounted = useRef(false);
  const canRecord = typeof window !== "undefined" && typeof window.MediaRecorder !== "undefined";

  const dropClip = () => {
    if (clipUrl.current) URL.revokeObjectURL(clipUrl.current);
    clipUrl.current = null;
    setClip(null);
  };
  const stopRecording = (discard: boolean) => {
    const r = recorder.current;
    if (!r) return;
    r.discard = discard;
    r.timers.forEach((id) => window.clearTimeout(id));
    if (r.mr.state !== "inactive") r.mr.stop();
  };

  const stop = () => {
    stopRecording(true);
    recorder.current = null;
    const r = rig.current;
    rig.current = null;
    if (r) {
      r.monitor.disconnect(); // silent right away: closing the audio graph takes a moment
      r.stream.getTracks().forEach((tr) => tr.stop());
      void r.ctx.close().catch(() => {});
    }
    dropClip();
    setRecLeft(null);
    setListen(false);
    setGateOpen(false);
    if (!unmounted.current) setState("off");
  };

  const start = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(t.checkUnsupported);
      return;
    }
    setState("starting");
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    try {
      const ms = loadMic();
      const noise = withoutKrisp(ms.noise); // Krisp needs the LiveKit room, and the check never connects to it
      stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(noise) });
      ctx = new AudioContext({ latencyHint: "interactive" });
      await ctx.resume();
      const chain = await buildVoiceChain(ctx, stream, ms, setGateOpen);
      const monitor = ctx.createGain();
      monitor.gain.value = 0;
      // The limiter after the headphone volume keeps a high setting from clipping.
      chain.output.connect(monitor).connect(limiter(ctx)).connect(ctx.destination);
      const recOut = ctx.createMediaStreamDestination();
      chain.output.connect(recOut);
      if (unmounted.current) throw new Error("unmounted");
      const opened = JSON.stringify(micConstraints(noise));
      rig.current = { ctx, stream, gate: chain.gate, meter: chain.meter, monitor, recOut, opened, useInput: chain.useInput, queue: Promise.resolve() };
      setListen(false);
      setState("on");
    } catch (e) {
      stream?.getTracks().forEach((tr) => tr.stop());
      void ctx?.close().catch(() => {});
      if (unmounted.current) return;
      const name = e instanceof Error ? e.name : "";
      if (name !== "NotAllowedError" && name !== "NotFoundError") console.error(e);
      setError(name === "NotAllowedError" ? t.checkDenied : name === "NotFoundError" ? t.noMicrophone : t.checkFailed);
      setState("off");
    }
  };

  // Leaving the page (or going live, which unmounts this) releases the mic, the audio graph and the recording.
  const stopRef = useRef(stop);
  stopRef.current = stop;
  useEffect(() => {
    unmounted.current = false;
    const release = stopRef;
    const handle = releaseRef;
    handle.current = () => release.current();
    return () => {
      handle.current = null;
      unmounted.current = true;
      release.current();
    };
  }, [releaseRef]);

  // Settings changed here (or on another control) re-tune the running check at once. The browser only applies its
  // mic processing when the microphone is opened, so a change means opening it again.
  useEffect(() => {
    const r = rig.current;
    if (!r) return;
    r.gate.setEnabled(mic.gate);
    r.gate.setThreshold(mic.gateDb);
    const audio = checkConstraints(withoutKrisp(mic.noise), listen);
    const opened = JSON.stringify(audio);
    if (opened === r.opened) return;
    r.opened = opened;
    r.queue = r.queue
      .then(async () => {
        if (rig.current !== r || r.opened !== opened) return; // closed, or a newer choice is queued
        r.stream.getTracks().forEach((tr) => tr.stop());
        const stream = await navigator.mediaDevices.getUserMedia({ audio });
        if (rig.current !== r) return stream.getTracks().forEach((tr) => tr.stop());
        r.stream = stream;
        r.useInput(stream.getAudioTracks()[0]);
      })
      .catch((e) => {
        console.error(e);
        if (rig.current !== r) return;
        stopRef.current();
        setError(t.checkFailed);
      });
  }, [mic, state, listen, t]);

  // Hearing yourself: a short ramp, so switching doesn't click.
  useEffect(() => {
    const r = rig.current;
    if (r) r.monitor.gain.setTargetAtTime(listen ? monitorPct / 100 : 0, r.ctx.currentTime, 0.02);
  }, [listen, monitorPct, state]);

  // Mic meter
  useEffect(() => {
    if (state !== "on") return;
    const buf = new Float32Array(1024);
    let raf = 0;
    const draw = () => {
      const r = rig.current;
      if (r) meterRef.current?.style.setProperty("--level", peakLevel(r.meter, buf).toFixed(3));
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [state]);

  const record = () => {
    const r = rig.current;
    if (!r || !canRecord || recorder.current) return;
    dropClip();
    let mr: MediaRecorder;
    try {
      mr = new MediaRecorder(r.recOut.stream);
    } catch {
      setError(t.checkNoRecorder);
      return;
    }
    const chunks: Blob[] = [];
    const entry = { mr, discard: false, timers: [] as number[] };
    mr.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    mr.onstop = () => {
      entry.timers.forEach((id) => window.clearTimeout(id));
      if (recorder.current === entry) recorder.current = null;
      if (unmounted.current) return;
      setRecLeft(null);
      if (entry.discard || chunks.length === 0) return;
      const url = URL.createObjectURL(new Blob(chunks, { type: mr.mimeType || "audio/webm" }));
      clipUrl.current = url;
      setClip(url);
    };
    recorder.current = entry;
    mr.start();
    setRecLeft(CLIP_SECONDS);
    for (let s = 1; s < CLIP_SECONDS; s++) entry.timers.push(window.setTimeout(() => setRecLeft(CLIP_SECONDS - s), s * 1000));
    entry.timers.push(window.setTimeout(() => stopRecording(false), CLIP_SECONDS * 1000));
  };

  const recording = recLeft !== null;
  return (
    <div className="soundcheck space-y-3 border-t border-border pt-3">
      <div className="grid items-center gap-x-4 gap-y-2 sm:grid-cols-[auto_minmax(0,1fr)]">
        <Button
          variant="secondary"
          onClick={() => (state === "on" ? stop() : void start())}
          disabled={state === "starting"}
          aria-describedby="soundcheck-hint"
          className="max-sm:w-full"
        >
          <Icon name="headphones" />
          {state === "on" ? t.checkStop : state === "starting" ? t.checkStarting : t.checkStart}
        </Button>
        <p id="soundcheck-hint" className="golive-hint text-sm text-muted">
          {t.checkHint}
        </p>
      </div>
      {error && (
        <p role="alert" className="golive-error rounded-md border border-danger/40 bg-danger/5 px-3 py-2 text-sm font-medium text-danger">
          {error}
        </p>
      )}
      {state === "on" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <LevelMeter label={t.micLevel} icon="micSolid" t={t} meterRef={meterRef} />
          <div className="space-y-3">
            <div>
              <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                <input type="checkbox" className="size-4 shrink-0 accent-[var(--color-accent)]" checked={listen} onChange={(e) => setListen(e.target.checked)} aria-describedby="soundcheck-warn" />
                {t.checkListen}
              </label>
              <p id="soundcheck-warn" className="golive-hint flex gap-2 text-sm text-muted">
                <Icon name="headphones" size={16} className="mt-0.5 shrink-0" />
                {t.checkListenWarn}
              </p>
              {listen && (
                <div className="mt-2">
                  <Slider label={t.checkMonitor} value={monitorPct} min={MONITOR_MIN} max={MONITOR_MAX} step={10} suffix="%" onChange={changeMonitor} />
                  <p className="golive-hint text-sm text-muted">{t.checkMonitorHint}</p>
                </div>
              )}
            </div>
            {canRecord && (
              <div className="space-y-2">
                <Button variant="secondary" onClick={() => (recording ? stopRecording(false) : record())} className="max-sm:w-full">
                  {recording ? (
                    <>
                      <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-danger motion-reduce:animate-none" />
                      {format(t.checkRecording, { s: recLeft })}
                    </>
                  ) : (
                    <>
                      <Icon name="micSolid" />
                      {clip ? t.checkRecordAgain : t.checkRecord}
                    </>
                  )}
                </Button>
                {clip && !recording && (
                  <div className="space-y-1">
                    <p className="golive-hint text-sm text-muted">{t.checkClip}</p>
                    <audio controls src={clip} aria-label={t.checkClipLabel} className="w-full" />
                  </div>
                )}
              </div>
            )}
          </div>
          <MicControls mic={mic} onMic={onMic} noiseNote={noiseNote} inCheck gateOpen={gateOpen} t={t} />
        </div>
      )}
    </div>
  );
}

/** Level meter wrapper: the audio loop writes --level on it; plain bar by default, VU needle in the player designs. */
export function LevelMeter({
  label,
  icon,
  t,
  meterRef,
}: {
  label: string;
  icon: "micSolid" | "noteSolid";
  t: Dictionary["live"];
  meterRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div ref={meterRef} style={{ "--level": 0 } as React.CSSProperties} className="rec-meter">
      <div className="not-e">
        <LevelBar label={label} />
      </div>
      <div className="e-only">
        <VuMeter label={label} icon={icon} low={t.vuLow} high={t.vuHigh} />
      </div>
    </div>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 5,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex justify-between gap-3 text-sm text-muted">
        {label}
        <span className="font-mono">
          {value}
          {suffix}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--color-accent)]"
      />
    </label>
  );
}
