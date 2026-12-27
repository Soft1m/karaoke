"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon, cn } from "@/components/ui";
import { VISUAL_MODES, type VisualMode } from "@/components/stage/visualizer";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";

/** What the full-screen background follows. */
export type VisualSource = { ctx: AudioContext; input: AudioNode };

const MODE_KEY = "karaoke.stage.visual.v1";
const IDLE_MS = 3000;

/**
 * A quiet made-up beat for the background when it hears nothing: in silence many patterns are plain black.
 * It reaches only the picture, never the speakers.
 */
function idleSignal(ctx: AudioContext) {
  const out = ctx.createGain();
  out.gain.value = 0.3;
  const beat = ctx.createGain();
  beat.gain.value = 0.5;
  const tempo = ctx.createOscillator();
  tempo.frequency.value = 1.8;
  const depth = ctx.createGain();
  depth.gain.value = 0.5;
  tempo.connect(depth).connect(beat.gain);
  const bass = ctx.createOscillator();
  bass.frequency.value = 70;
  bass.connect(beat);
  const noise = ctx.createBufferSource();
  noise.buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = noise.buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * 0.35;
  noise.loop = true;
  noise.connect(beat);
  beat.connect(out);
  [tempo, bass, noise].forEach((n) => n.start());
  return out;
}

/** The singer's choice of background, remembered in this browser. */
export function useVisualMode() {
  const [mode, setMode] = useState<VisualMode>("milkdrop");
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(MODE_KEY);
    } catch {
      /* storage unavailable */
    }
    if (VISUAL_MODES.includes(saved as VisualMode)) setMode(saved as VisualMode);
    // The patterns move and flash: not by default for someone who asked for less motion.
    else if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) setMode("off");
  }, []);
  const choose = useCallback((next: VisualMode) => {
    setMode(next);
    try {
      window.localStorage.setItem(MODE_KEY, next);
    } catch {
      /* storage unavailable */
    }
  }, []);
  return [mode, choose] as const;
}

/**
 * The sound behind the background while the singer is off air. A page can't read what a YouTube player plays,
 * so the background gets it only if the singer shares this tab's sound; without that it moves to a made-up beat.
 * On air the broadcast's own voice and music are used instead.
 */
export function useOwnSound(wanted: boolean) {
  const [source, setSource] = useState<VisualSource | null>(null);
  const [listening, setListening] = useState(false);
  const [failed, setFailed] = useState(false);
  /** While Chrome asks which tab to share it may leave full screen by itself. */
  const asking = useRef(false);
  const rig = useRef<{ ctx: AudioContext; input: GainNode; idle: GainNode; stream: MediaStream | null } | null>(null);

  const close = useCallback(() => {
    const r = rig.current;
    rig.current = null;
    r?.stream?.getTracks().forEach((tr) => tr.stop());
    void r?.ctx.close().catch(() => {});
    setSource(null);
    setListening(false);
    setFailed(false);
  }, []);

  useEffect(() => {
    if (!wanted) return close();
    if (rig.current) return;
    const ctx = new AudioContext();
    void ctx.resume().catch(() => {});
    const input = ctx.createGain(); // never connected to the speakers: the player is already audible
    const idle = idleSignal(ctx);
    idle.connect(input);
    rig.current = { ctx, input, idle, stream: null };
    setSource({ ctx, input });
  }, [wanted, close]);
  useEffect(() => close, [close]);

  const listen = async () => {
    const r = rig.current;
    if (!r || asking.current) return;
    setFailed(false);
    asking.current = true;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false },
        preferCurrentTab: true,
        selfBrowserSurface: "include",
        systemAudio: "exclude",
        monitorTypeSurfaces: "exclude",
      } as DisplayMediaStreamOptions);
      stream.getVideoTracks().forEach((tr) => tr.stop()); // only the sound is used
      const track = stream.getAudioTracks()[0];
      if (!track || rig.current !== r) {
        stream.getTracks().forEach((tr) => tr.stop());
        if (rig.current === r) setFailed(true);
        return;
      }
      r.stream = stream;
      r.ctx.createMediaStreamSource(new MediaStream([track])).connect(r.input);
      r.idle.disconnect(); // the real music from here on
      void r.ctx.resume().catch(() => {});
      track.addEventListener("ended", () => {
        setListening(false);
        if (rig.current === r) r.idle.connect(r.input);
      });
      setListening(true);
    } catch {
      setFailed(true);
    } finally {
      asking.current = false;
    }
  };

  return { source, listening, failed, listen, asking };
}

/** True until the pointer and keyboard have been quiet for a moment: the controls then leave the picture. */
function useAwake() {
  const [awake, setAwake] = useState(true);
  useEffect(() => {
    let timer = setTimeout(() => setAwake(false), IDLE_MS);
    const wake = () => {
      setAwake(true);
      clearTimeout(timer);
      timer = setTimeout(() => setAwake(false), IDLE_MS);
    };
    const events = ["pointermove", "pointerdown", "keydown"] as const;
    events.forEach((e) => window.addEventListener(e, wake));
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, wake));
    };
  }, []);
  return awake;
}

const key =
  "inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-semibold text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

export function TheaterBar({
  playing,
  onPlayPause,
  onRestart,
  volume,
  onVolume,
  mode,
  onMode,
  onNext,
  canListen,
  onListen,
  listenFailed,
  native,
  onNative,
  onExit,
  t,
}: {
  playing: boolean;
  onPlayPause: () => void;
  onRestart: () => void;
  /** Null when there is no player to set. */
  volume: number | null;
  onVolume: (v: number) => void;
  mode: VisualMode;
  onMode: (m: VisualMode) => void;
  onNext: () => void;
  /** Offer to share the tab's sound with the background. */
  canListen: boolean;
  onListen: () => void;
  listenFailed: boolean;
  /** The browser is in real full screen; otherwise the view only covers the page. */
  native: boolean;
  /** Absent while on air, when the browser's full screen must not be used. */
  onNative?: () => void;
  onExit: () => void;
  t: Dictionary;
}) {
  const s = t.stage;
  const awake = useAwake();
  const playRef = useRef<HTMLButtonElement>(null);
  useEffect(() => playRef.current?.focus({ preventScroll: true }), []);
  const labels: Record<VisualMode, string> = { milkdrop: s.visualMilkdrop, bars: s.visualBars, off: s.visualOff };
  return (
    <div
      className={cn(
        "absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2 p-3 transition-opacity duration-300 focus-within:opacity-100",
        awake ? "opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      {(listenFailed || (canListen && mode !== "off")) && (
        <p className="max-w-xl rounded-md bg-black/80 px-3 py-1.5 text-center text-sm text-white">{listenFailed ? s.listenFailed : s.listenHint}</p>
      )}
      <div className="flex max-w-full flex-wrap items-center justify-center gap-1 rounded-lg border border-white/25 bg-black/80 p-1.5">
        <button ref={playRef} type="button" className={key} aria-label={playing ? t.karaoke.pause : t.karaoke.play} onClick={onPlayPause}>
          <Icon name={playing ? "pause" : "play"} />
        </button>
        <button type="button" className={key} aria-label={t.karaoke.restart} onClick={onRestart}>
          <Icon name="prev" />
        </button>
        {volume !== null && (
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={volume}
            aria-label={s.volume}
            onChange={(e) => onVolume(Number(e.target.value))}
            className="mx-1 w-24 accent-[#6ff0e2]"
          />
        )}
        <div role="group" aria-label={s.visualLabel} className="flex rounded-md border border-white/25 p-0.5">
          {VISUAL_MODES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => onMode(m)}
              className={cn(key, "h-10", mode === m && "bg-white !text-black hover:bg-white")}
            >
              {labels[m]}
            </button>
          ))}
        </div>
        {mode === "milkdrop" && (
          <button type="button" className={key} onClick={onNext}>
            <Icon name="next" />
            {s.visualNext}
          </button>
        )}
        {canListen && mode !== "off" && (
          <button type="button" className={cn(key, "border border-white/40")} onClick={onListen}>
            <Icon name="note" />
            {s.listen}
          </button>
        )}
        {!native && onNative && (
          <button type="button" className={key} aria-label={t.karaoke.fullscreen} onClick={onNative}>
            <Icon name="fullscreen" />
          </button>
        )}
        <button type="button" className={cn(key, "border border-white/40")} onClick={onExit}>
          <Icon name="shrink" />
          {s.exitFull}
        </button>
      </div>
    </div>
  );
}
