"use client";
import { useEffect, useRef, useState } from "react";
import { AudioPresets, Room, RoomEvent, Track } from "livekit-client";
import { Button, Icon, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { getPerformerLiveToken } from "@/app/live-actions";
import { canGoLive, isPerformanceOver, type LiveStatus } from "@/lib/domain/live";
import { createNoiseGate } from "./noise-gate";
import { useLiveStatus } from "./use-live-status";
import { LevelBar, VuMeter } from "@/components/player/controls";

type Status = "idle" | "starting" | "live" | "error";
type Rig = {
  room: Room;
  ctx: AudioContext;
  streams: MediaStream[];
  latencyMs: number;
  micTrack: MediaStreamTrack;
  gate: Awaited<ReturnType<typeof createNoiseGate>>;
  voiceMeter: AnalyserNode;
  musicMeter: AnalyserNode;
};

const RAW_AUDIO = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
const MIC_KEY = "karaoke.live.mic.v1";
type MicSettings = { cleanup: boolean; gate: boolean; gateDb: number };
const MIC_DEFAULTS: MicSettings = { cleanup: true, gate: true, gateDb: -45 };
const micConstraints = (cleanup: boolean) => ({ echoCancellation: cleanup, noiseSuppression: cleanup, autoGainControl: false });
function loadMic(): MicSettings {
  try {
    const raw = window.localStorage.getItem(MIC_KEY);
    if (raw) return { ...MIC_DEFAULTS, ...(JSON.parse(raw) as Partial<MicSettings>) };
  } catch {
    /* storage unavailable */
  }
  return MIC_DEFAULTS;
}

/** A failure with a message that is already translated for the performer. */
class LiveError extends Error {}

/** What the performer's screen reports to the host every 250 ms. */
export type StageState = { lyricMs: number; playing: boolean; mode: "singer" | "minus"; videoHasLyrics: boolean; trackMs: number; durationMs: number };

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
  t,
}: {
  performanceId: string;
  initialStatus: LiveStatus;
  getState: () => StageState;
  /** The part of the page to show to the host (video + lyrics). */
  getCropElement?: () => HTMLElement | null;
  t: Dictionary["live"];
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const turn = useLiveStatus(performanceId, initialStatus);
  const allowed = canGoLive(turn);
  const over = isPerformanceOver(turn);
  const rig = useRef<Rig | null>(null);
  const [mic, setMic] = useState<MicSettings>(MIC_DEFAULTS);
  const [gateOpen, setGateOpen] = useState(false);
  useEffect(() => setMic(loadMic()), []);
  const updateMic = (patch: Partial<MicSettings>) => {
    const next = { ...mic, ...patch };
    setMic(next);
    try {
      window.localStorage.setItem(MIC_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
    const r = rig.current;
    if (!r) return;
    if (patch.gate !== undefined) r.gate.setEnabled(next.gate);
    if (patch.gateDb !== undefined) r.gate.setThreshold(next.gateDb);
    if (patch.cleanup !== undefined) void r.micTrack.applyConstraints(micConstraints(next.cleanup)).catch(() => {});
  };
  const voiceBar = useRef<HTMLDivElement>(null);
  const musicBar = useRef<HTMLDivElement>(null);
  const getStateRef = useRef(getState);
  getStateRef.current = getState;
  // Set on unmount: a start() still in flight must tear itself down instead of leaving the mic/tab capture on.
  const unmounted = useRef(false);

  const stop = async () => {
    const r = rig.current;
    rig.current = null;
    if (!r) return;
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
    setStatus("starting");
    const streams: MediaStream[] = [];
    let ctx: AudioContext | null = null;
    let room: Room | null = null;
    try {
      const tok = await getPerformerLiveToken(performanceId);
      if (!tok.ok) throw new LiveError(tok.error === "notConfigured" ? t.notConfigured : tok.error === "notYourTurn" ? t.notYourTurn : t.forbidden);

      // 1) This tab: its sound is the karaoke track, its picture is what the host may show. Chrome/Edge desktop.
      const tab = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 24, max: 30 }, width: { ideal: 1280 }, height: { ideal: 720 } },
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

      // 2) Microphone, unprocessed by the browser (its noise suppression would eat the singing).
      const ms = loadMic();
      const mic = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(ms.cleanup) });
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

      const voiceOut = ctx.createMediaStreamDestination();
      const micMono = ctx.createGain();
      micMono.channelCount = 1;
      micMono.channelCountMode = "explicit";
      micMono.channelInterpretation = "speakers";
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -24;
      comp.knee.value = 10;
      comp.ratio.value = 3;
      comp.attack.value = 0.005;
      comp.release.value = 0.2;
      const makeup = ctx.createGain();
      makeup.gain.value = 2;
      const gate = await createNoiseGate(ctx, ms.gateDb, setGateOpen);
      gate.setEnabled(ms.gate);
      const voiceLimiter = limiter(ctx);
      const voiceMeter = ctx.createAnalyser();
      ctx.createMediaStreamSource(mic).connect(micMono).connect(gate.node).connect(comp).connect(makeup).connect(voiceLimiter).connect(voiceOut);
      voiceLimiter.connect(voiceMeter);

      const musicOut = ctx.createMediaStreamDestination();
      musicOut.channelCount = 2;
      const musicMeter = ctx.createAnalyser();
      const musicSrc = ctx.createMediaStreamSource(new MediaStream(tab.getAudioTracks()));
      musicSrc.connect(musicOut);
      musicSrc.connect(musicMeter);

      // 4) Publish voice, music and the picture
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
      if (video) {
        await lp.publishTrack(video, {
          name: "stage",
          source: Track.Source.ScreenShare,
          simulcast: false,
          videoEncoding: { maxBitrate: 1_500_000, maxFramerate: 24 },
        });
        video.addEventListener("ended", () => void stop());
      }

      rig.current = { room, ctx, streams, latencyMs, voiceMeter, musicMeter, micTrack: mic.getAudioTracks()[0], gate };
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
    const level = (a: AnalyserNode) => {
      a.getFloatTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v));
      return Math.min(1, peak);
    };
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
        }),
      );
      r.room.localParticipant.publishData(payload, { reliable: false, topic: "pos" }).catch(() => {});
    }, 250);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(id);
    };
  }, [status, performanceId]);

  useEffect(() => {
    unmounted.current = false;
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
          <div className="space-y-2 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={mic.cleanup} onChange={(e) => updateMic({ cleanup: e.target.checked })} />
              {t.noiseCleanup}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={mic.gate} onChange={(e) => updateMic({ gate: e.target.checked })} />
              {t.noiseGate}
              {mic.gate && (
                <span className={cn("ml-1 rounded px-1.5 text-sm", gateOpen ? "bg-success/15 text-success" : "bg-border text-muted")}>
                  {gateOpen ? t.gateOpen : t.gateClosed}
                </span>
              )}
            </label>
            {mic.gate && (
              <Slider label={t.gateThreshold} value={mic.gateDb} min={-70} max={-20} step={1} suffix=" dB" onChange={(v) => updateMic({ gateDb: v })} />
            )}
            <p className="text-sm text-muted">{t.gateHint}</p>
          </div>
          <p className="text-sm text-muted sm:col-span-2">{t.hostMixes}</p>
        </div>
      )}
    </section>
  );
}

function limiter(ctx: AudioContext) {
  const l = ctx.createDynamicsCompressor();
  l.threshold.value = -2;
  l.knee.value = 0;
  l.ratio.value = 20;
  l.attack.value = 0.002;
  l.release.value = 0.1;
  return l;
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
