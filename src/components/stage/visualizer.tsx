"use client";
import { useEffect, useRef, useState } from "react";
import type { Visualizer } from "butterchurn";
import { spectrumBands } from "./spectrum";

/** What moves behind the stage: Milkdrop (the visualizer of the old Winamp player), spectrum bars, or nothing. */
export type VisualMode = "milkdrop" | "bars" | "off";
export const VISUAL_MODES: readonly VisualMode[] = ["milkdrop", "bars", "off"];

const PRESET_MS = 30_000;
const BLEND_S = 2.7;
/** Drawn small and stretched: the computer is also sending the picture to Discord. */
const MAX_WIDTH = 1280;
const FRAME_MS = 1000 / 31;
/** Where the spectrum bars stand: above the singer's name, which covers the bottom of the window. */
const BASE = 0.66;

type Props = {
  mode: Exclude<VisualMode, "off">;
  /** Raised by the host to move to the next pattern. */
  step: number;
  /** Show this pattern and stay on it until it changes: the stage window copying the singer's background. */
  preset?: number;
  /** Told which pattern is on screen. */
  onPreset?: (index: number) => void;
  ctx: AudioContext;
  /** What the picture follows: voice and music together, before the host's volume. */
  input: AudioNode;
  className?: string;
};

export function StageVisualizer(props: Props) {
  const [noWebGl, setNoWebGl] = useState(false);
  const mode = noWebGl ? "bars" : props.mode;
  // A canvas keeps the first kind of drawing context it gave out, so each mode gets its own.
  return mode === "milkdrop" ? (
    <Milkdrop key="milkdrop" {...props} onUnsupported={() => setNoWebGl(true)} />
  ) : (
    <Bars key="bars" {...props} />
  );
}

/** Keeps the canvas at the size it is shown at (capped), and calls `draw` about 30 times a second. */
function runFrames(canvas: HTMLCanvasElement, resize: (w: number, h: number) => void, draw: () => void) {
  const fit = () => {
    const scale = Math.min(1, MAX_WIDTH / Math.max(1, canvas.clientWidth));
    const w = Math.max(2, Math.round(canvas.clientWidth * scale));
    const h = Math.max(2, Math.round(canvas.clientHeight * scale));
    if (w === canvas.width && h === canvas.height) return;
    canvas.width = w;
    canvas.height = h;
    resize(w, h);
  };
  const watcher = new ResizeObserver(fit);
  watcher.observe(canvas);
  canvas.width = 0; // the first fit always runs
  fit();
  let raf = 0;
  let last = 0;
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    if (now - last < FRAME_MS) return;
    last = now;
    draw();
  };
  raf = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(raf);
    watcher.disconnect();
  };
}

function Milkdrop({ step, preset, onPreset, ctx, input, className, onUnsupported }: Props & { onUnsupported: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const next = useRef<(n: number) => void>(() => {});
  const jump = useRef<(target: number | undefined) => void>(() => {});
  const follow = useRef(preset);
  follow.current = preset;
  const report = useRef(onPreset);
  report.current = onPreset;
  const unsupported = useRef(onUnsupported);
  unsupported.current = onUnsupported;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!document.createElement("canvas").getContext("webgl2")) return unsupported.current();
    let gone = false;
    let cleanup = () => {};
    void (async () => {
      const [lib, pack] = await Promise.all([import("butterchurn"), import("butterchurn-presets/lib/butterchurnPresetsMinimal.min.js")]);
      if (gone) return;
      const presets = Object.values(interop(pack.default, "getPresets").getPresets());
      const butterchurn = interop(lib.default, "createVisualizer");
      const visualizer: Visualizer = butterchurn.createVisualizer(ctx, canvas, { width: canvas.clientWidth, height: canvas.clientHeight, pixelRatio: 1 });
      visualizer.connectAudio(input);
      let index = follow.current ?? Math.floor(Math.random() * presets.length);
      let timer: ReturnType<typeof setTimeout>;
      const wait = () => {
        clearTimeout(timer);
        if (follow.current === undefined) timer = setTimeout(() => show(1, BLEND_S), PRESET_MS);
      };
      const show = (n: number, blend: number) => {
        index = (index + n) % presets.length;
        visualizer.loadPreset(presets[index], blend);
        report.current?.(index);
        wait();
      };
      show(0, 0);
      next.current = (n) => show(n, BLEND_S);
      jump.current = (target) => {
        if (target === undefined || target % presets.length === index) wait();
        else show((target - index + presets.length) % presets.length, BLEND_S);
      };
      const stopFrames = runFrames(canvas, (w, h) => visualizer.setRendererSize(w, h), () => visualizer.render());
      cleanup = () => {
        stopFrames();
        clearTimeout(timer);
        next.current = () => {};
        jump.current = () => {};
        try {
          visualizer.disconnectAudio(input);
        } catch {
          /* the audio graph is already closed */
        }
      };
    })().catch((e) => {
      console.error(e);
      if (!gone) unsupported.current();
    });
    return () => {
      gone = true;
      cleanup();
    };
  }, [ctx, input]);

  const seen = useRef(step);
  useEffect(() => {
    if (step !== seen.current && follow.current === undefined) next.current(1);
    seen.current = step;
  }, [step]);
  useEffect(() => jump.current(preset), [preset]);

  return <canvas ref={canvasRef} aria-hidden className={className} />;
}

/** These packages are bundles from before ES modules: the object is sometimes one `default` further down. */
function interop<T extends object>(mod: T, method: keyof T & string): T {
  return method in mod ? mod : (mod as unknown as { default: T }).default;
}

function Bars({ input, ctx, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.6;
    input.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    const COUNT = 48;
    const peaks = new Array<number>(COUNT).fill(0);
    let w = 0;
    let h = 0;
    let fill: CanvasGradient | string = "#3c3";
    const stop = runFrames(
      canvas,
      (width, height) => {
        w = width;
        h = height;
        const gradient = g.createLinearGradient(0, height * BASE, 0, 0);
        gradient.addColorStop(0, "#19c419");
        gradient.addColorStop(0.55, "#d8e21b");
        gradient.addColorStop(1, "#ff3b1f");
        fill = gradient;
      },
      () => {
        analyser.getByteFrequencyData(data);
        g.clearRect(0, 0, w, h);
        const slot = w / COUNT;
        const block = Math.max(4, Math.round(h / 60));
        const floor = Math.round(h * BASE);
        spectrumBands(data, COUNT).forEach((level, i) => {
          const tall = Math.round((level * floor * 0.92) / block) * block;
          g.fillStyle = fill;
          for (let y = 0; y < tall; y += block) g.fillRect(i * slot + 1, floor - y - block + 2, slot - 2, block - 2);
          // A faint reflection below: it is mostly behind the singer's name.
          g.globalAlpha = 0.25;
          for (let y = 0; y < tall && floor + y < h; y += block) g.fillRect(i * slot + 1, floor + y + 4, slot - 2, block - 2);
          g.globalAlpha = 1;
          peaks[i] = Math.max(tall, peaks[i] - block / 2);
          g.fillStyle = "#d9f6ff";
          g.fillRect(i * slot + 1, floor - peaks[i] - 3, slot - 2, 2);
        });
      },
    );
    return () => {
      stop();
      try {
        input.disconnect(analyser);
      } catch {
        /* already disconnected */
      }
    };
  }, [ctx, input]);
  return <canvas ref={canvasRef} aria-hidden className={className} />;
}
