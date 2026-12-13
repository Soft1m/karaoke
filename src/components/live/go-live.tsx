"use client";
import { useEffect, useRef, useState } from "react";
import { AudioPresets, Room, Track } from "livekit-client";
import { Button, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { getPerformerLiveToken } from "@/app/live-actions";

type Status = "idle" | "starting" | "live" | "error";
type Rig = {
  room: Room;
  ctx: AudioContext;
  streams: MediaStream[];
  latencyMs: number;
  voiceMeter: AnalyserNode;
  musicMeter: AnalyserNode;
};

const RAW_AUDIO = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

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
  getState,
  getCropElement,
  t,
}: {
  performanceId: string;
  getState: () => StageState;
  /** The part of the page to show to the host (video + lyrics). */
  getCropElement?: () => HTMLElement | null;
  t: Dictionary["live"];
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const rig = useRef<Rig | null>(null);
  const voiceBar = useRef<HTMLDivElement>(null);
  const musicBar = useRef<HTMLDivElement>(null);
  const getStateRef = useRef(getState);
  getStateRef.current = getState;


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
    setStatus("starting");
    const streams: MediaStream[] = [];
    try {
      const tok = await getPerformerLiveToken(performanceId);
      if (!tok.ok) throw new Error(tok.error === "notConfigured" ? t.notConfigured : t.forbidden);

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
      if (tab.getAudioTracks().length === 0) throw new Error(t.noTabAudio);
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
      const mic = await navigator.mediaDevices.getUserMedia({ audio: RAW_AUDIO });
      streams.push(mic);

      // 3) Two chains on one AudioContext (one clock). No volumes or delays are applied here —
      //    the host mixes with their own absolute settings.
      //    voice: mono → compressor → fixed makeup → limiter → voice track (evened-out level)
      //    music: as captured → music track
      const ctx = new AudioContext({ latencyHint: "interactive" });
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
      comp.threshold.value = -30;
      comp.knee.value = 10;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.2;
      const makeup = ctx.createGain();
      makeup.gain.value = 3;
      const voiceLimiter = limiter(ctx);
      const voiceMeter = ctx.createAnalyser();
      ctx.createMediaStreamSource(mic).connect(micMono).connect(comp).connect(makeup).connect(voiceLimiter).connect(voiceOut);
      voiceLimiter.connect(voiceMeter);

      const musicOut = ctx.createMediaStreamDestination();
      musicOut.channelCount = 2;
      const musicMeter = ctx.createAnalyser();
      const musicSrc = ctx.createMediaStreamSource(new MediaStream(tab.getAudioTracks()));
      musicSrc.connect(musicOut);
      musicSrc.connect(musicMeter);

      // 4) Publish voice, music and the picture
      const room = new Room({ adaptiveStream: false, dynacast: false });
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

      rig.current = { room, ctx, streams, latencyMs, voiceMeter, musicMeter };
      setStatus("live");
    } catch (e) {
      streams.forEach((st) => st.getTracks().forEach((tr) => tr.stop()));
      const msg = e instanceof Error ? e.message : String(e);
      setError(/denied|NotAllowed/i.test(msg) ? t.permissionDenied : msg);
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
        if (voiceBar.current) voiceBar.current.style.width = `${level(r.voiceMeter) * 100}%`;
        if (musicBar.current) musicBar.current.style.width = `${level(r.musicMeter) * 100}%`;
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

  useEffect(() => () => void stop(), []);

  return (
    <section className={cn("space-y-3 rounded-lg border p-3 text-sm", status === "live" ? "border-danger/60 bg-danger/5" : "border-border bg-surface")}>
      <div className="flex flex-wrap items-center gap-2">
        {status === "live" ? (
          <>
            <span className="flex items-center gap-1.5 font-semibold text-danger">
              <span className="size-2 animate-pulse rounded-full bg-danger" /> {t.onAir}
            </span>
            <Button size="sm" variant="secondary" className="ml-auto" onClick={() => void stop()}>
              {t.stop}
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" onClick={() => void start()} disabled={status === "starting"}>
              🎙 {status === "starting" ? t.starting : t.goLive}
            </Button>
            <span className="text-xs text-muted">{t.hint}</span>
          </>
        )}
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
      {status !== "live" && (
        <ol className="list-decimal space-y-0.5 pl-5 text-xs text-muted">
          <li>{t.step1}</li>
          <li>{t.step2}</li>
          <li>{t.step3}</li>
        </ol>
      )}
      {status === "live" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Meter label={t.micLevel} barRef={voiceBar} />
          <Meter label={t.musicLevel} barRef={musicBar} />
          <p className="text-xs text-muted sm:col-span-2">{t.hostMixes}</p>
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

export function Meter({ label, barRef }: { label: string; barRef: React.RefObject<HTMLDivElement | null> }) {
  return (
    <div>
      <p className="mb-1 text-xs text-muted">{label}</p>
      <div className="h-2 overflow-hidden rounded-full bg-border">
        <div ref={barRef} className="h-full bg-success transition-[width] duration-75" style={{ width: "0%" }} />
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
      <span className="mb-1 flex justify-between text-xs text-muted">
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
