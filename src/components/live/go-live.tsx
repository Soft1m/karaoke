"use client";
import { useEffect, useRef, useState } from "react";
import { AudioPresets, Room, RoomEvent, Track } from "livekit-client";
import { Button, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { getPerformerLiveToken } from "@/app/live-actions";

type Status = "idle" | "starting" | "live" | "error";
type Rig = {
  room: Room;
  ctx: AudioContext;
  streams: MediaStream[];
  trackDelay: DelayNode;
  micGain: GainNode;
  trackGain: GainNode;
  micMeter: AnalyserNode;
  outMeter: AnalyserNode;
};

const RAW_AUDIO = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

/** What the performer's screen reports to the host every 250 ms. */
export type StageState = { lyricMs: number; playing: boolean; mode: "singer" | "minus"; videoHasLyrics: boolean; trackMs: number; durationMs: number };
/** Mix settings, adjustable by the performer or remotely by the host. */
export type MixSettings = { micVol: number; trackVol: number; delayMs: number };

/**
 * Performer side of the live stage.
 * Captures this tab's audio (the karaoke track) + the microphone, mixes them in the browser
 * and publishes ONE audio track. Voice and music travel together, so listeners hear them in sync.
 * Also sends the current lyric position so the host can show the lyrics.
 */
export function GoLive({
  performanceId,
  getState,
  t,
}: {
  performanceId: string;
  getState: () => StageState;
  t: Dictionary["live"];
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [delayMs, setDelayMs] = useState(80);
  const [micVol, setMicVol] = useState(150);
  const [trackVol, setTrackVol] = useState(80);
  const rig = useRef<Rig | null>(null);
  const micBar = useRef<HTMLDivElement>(null);
  const outBar = useRef<HTMLDivElement>(null);
  const getStateRef = useRef(getState);
  getStateRef.current = getState;
  const settingsRef = useRef<MixSettings>({ micVol, trackVol, delayMs });
  settingsRef.current = { micVol, trackVol, delayMs };
  const [remoteNote, setRemoteNote] = useState(false);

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

      // 1) This tab's audio = the karaoke track. Chrome/Edge desktop only.
      const tab = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: { ...RAW_AUDIO, suppressLocalAudioPlayback: false },
        preferCurrentTab: true,
        selfBrowserSurface: "include",
        systemAudio: "exclude",
        surfaceSwitching: "exclude",
        monitorTypeSurfaces: "exclude",
      } as DisplayMediaStreamOptions);
      streams.push(tab);
      if (tab.getAudioTracks().length === 0) throw new Error(t.noTabAudio);
      tab.getVideoTracks().forEach((v) => (v.enabled = false)); // we only need the sound

      // 2) Microphone, unprocessed (noise suppression would eat the singing).
      const mic = await navigator.mediaDevices.getUserMedia({ audio: RAW_AUDIO });
      streams.push(mic);

      // 3) Mix: track → delay → gain ─┐
      //         mic           → gain ─┴→ one stereo output
      const ctx = new AudioContext({ latencyHint: "interactive" });
      await ctx.resume();
      const out = ctx.createMediaStreamDestination();
      out.channelCount = 2;
      const trackSrc = ctx.createMediaStreamSource(new MediaStream(tab.getAudioTracks()));
      const micSrc = ctx.createMediaStreamSource(mic);
      // The singer hears the track after the output latency and their voice reaches us after the input
      // latency, so the voice lags the captured track by roughly both. Delay the track to line them up.
      const suggested = Math.round(((ctx.outputLatency || 0.02) + (ctx.baseLatency || 0.01)) * 1000 + 40);
      const trackDelay = ctx.createDelay(1);
      trackDelay.delayTime.value = suggested / 1000;
      const trackGain = ctx.createGain();
      trackGain.gain.value = trackVol / 100;
      // Voice chain: force mono (many USB mics put the voice in the left channel only) →
      // compressor (evens out quiet and loud singing) → makeup gain → volume.
      const micMono = ctx.createGain();
      micMono.channelCount = 1;
      micMono.channelCountMode = "explicit";
      micMono.channelInterpretation = "speakers";
      const micComp = ctx.createDynamicsCompressor();
      micComp.threshold.value = -30;
      micComp.knee.value = 10;
      micComp.ratio.value = 4;
      micComp.attack.value = 0.005;
      micComp.release.value = 0.2;
      const micMakeup = ctx.createGain();
      micMakeup.gain.value = 2.5; // ≈ +8 dB after compression
      const micGain = ctx.createGain();
      micGain.gain.value = micVol / 100;
      // Master limiter so a loud voice + loud music never clip
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -2;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.1;
      limiter.connect(out);
      const micMeter = ctx.createAnalyser();
      const outMeter = ctx.createAnalyser();
      trackSrc.connect(trackDelay).connect(trackGain).connect(limiter);
      micSrc.connect(micMono).connect(micComp).connect(micMakeup).connect(micGain).connect(limiter);
      micGain.connect(micMeter);
      trackGain.connect(outMeter);
      micGain.connect(outMeter);
      setDelayMs(suggested);
      settingsRef.current = { ...settingsRef.current, delayMs: suggested };

      // 4) Publish
      const room = new Room({ adaptiveStream: false, dynacast: false });
      // The host can adjust this mix remotely (for sound checks and the Discord demo).
      room.on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
        if (topic !== "ctl" || !participant?.identity.startsWith("host:")) return;
        try {
          const m = JSON.parse(new TextDecoder().decode(payload)) as Partial<MixSettings> & { type?: string; performanceId?: string };
          if (m.type !== "set" || m.performanceId !== performanceId) return;
          const clamp = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : null);
          const mv = clamp(m.micVol, 0, 400);
          const tv = clamp(m.trackVol, 0, 150);
          const dm = clamp(m.delayMs, 0, 500);
          if (mv !== null) setMicVol(mv);
          if (tv !== null) setTrackVol(tv);
          if (dm !== null) setDelayMs(dm);
          setRemoteNote(true);
        } catch {
          /* ignore malformed */
        }
      });
      await room.connect(tok.url, tok.token, { autoSubscribe: false });
      await room.localParticipant.publishTrack(out.stream.getAudioTracks()[0], {
        name: "karaoke-mix",
        source: Track.Source.Microphone,
        audioPreset: AudioPresets.musicHighQualityStereo,
        forceStereo: true,
        dtx: false,
        red: true,
      });
      tab.getVideoTracks()[0]?.addEventListener("ended", () => void stop());

      rig.current = { room, ctx, streams, trackDelay, micGain, trackGain, micMeter, outMeter };
      setStatus("live");
    } catch (e) {
      streams.forEach((s) => s.getTracks().forEach((tr) => tr.stop()));
      const msg = e instanceof Error ? e.message : String(e);
      setError(/denied|NotAllowed/i.test(msg) ? t.permissionDenied : msg);
      setStatus("error");
    }
  };

  // Live controls
  useEffect(() => {
    if (rig.current) rig.current.trackDelay.delayTime.value = delayMs / 1000;
  }, [delayMs]);
  useEffect(() => {
    if (rig.current) rig.current.micGain.gain.value = micVol / 100;
  }, [micVol]);
  useEffect(() => {
    if (rig.current) rig.current.trackGain.gain.value = trackVol / 100;
  }, [trackVol]);

  // Meters + lyric position for the host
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
        if (micBar.current) micBar.current.style.width = `${level(r.micMeter) * 100}%`;
        if (outBar.current) outBar.current.style.width = `${level(r.outMeter) * 100}%`;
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
          settings: settingsRef.current,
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
      {status === "live" && remoteNote && <p className="text-xs text-muted">{t.remoteAdjusted}</p>}
      {status !== "live" && (
        <ol className="list-decimal space-y-0.5 pl-5 text-xs text-muted">
          <li>{t.step1}</li>
          <li>{t.step2}</li>
          <li>{t.step3}</li>
        </ol>
      )}
      {status === "live" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Meter label={t.micLevel} barRef={micBar} />
          <Meter label={t.outLevel} barRef={outBar} />
          <Slider label={t.micVolume} value={micVol} min={0} max={400} step={10} onChange={setMicVol} suffix="%" />
          <Slider label={t.trackVolume} value={trackVol} min={0} max={150} onChange={setTrackVol} suffix="%" />
          <div className="sm:col-span-2">
            <Slider label={t.syncDelay} value={delayMs} min={0} max={500} step={10} onChange={setDelayMs} suffix=" ms" />
            <p className="mt-1 text-xs text-muted">{t.syncHint}</p>
          </div>
        </div>
      )}
    </section>
  );
}

function Meter({ label, barRef }: { label: string; barRef: React.RefObject<HTMLDivElement | null> }) {
  return (
    <div>
      <p className="mb-1 text-xs text-muted">{label}</p>
      <div className="h-2 overflow-hidden rounded-full bg-border">
        <div ref={barRef} className="h-full bg-success transition-[width] duration-75" style={{ width: "0%" }} />
      </div>
    </div>
  );
}

function Slider({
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
