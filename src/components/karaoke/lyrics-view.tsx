"use client";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/components/ui";
import { countdownTo, findActiveLine, lineProgress, type LyricLine } from "@/lib/domain/lyrics";

/**
 * Scrolling karaoke lyrics driven by `getMs` (playback position incl. offset).
 * Runs its own requestAnimationFrame loop; React re-renders only when the active
 * line or countdown changes — the fill animation is written straight to a CSS variable.
 */
export function LyricsView({
  lines,
  getMs,
  labels,
  className,
}: {
  lines: LyricLine[];
  getMs: () => number;
  labels: { getReady: string; end: string };
  className?: string;
}) {
  const [active, setActive] = useState(-1);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const getMsRef = useRef(getMs);
  getMsRef.current = getMs;

  useEffect(() => {
    let raf = 0;
    let lastActive = -2;
    let lastCountdown: number | null = -1;
    let lastFinished = false;
    const tick = () => {
      try {
        step();
      } catch {
        /* keep animating even if one frame fails */
      }
      raf = requestAnimationFrame(tick);
    };
    const step = () => {
      const ms = getMsRef.current();
      const idx = findActiveLine(lines, ms);
      if (idx !== lastActive) {
        lastActive = idx;
        setActive(idx);
      }
      const cd = countdownTo(lines, ms);
      if (cd !== lastCountdown) {
        lastCountdown = cd;
        setCountdown(cd);
      }
      const last = lines.at(-1);
      const done = !!last && last.endMs !== null && ms > last.endMs + 1500;
      if (done !== lastFinished) {
        lastFinished = done;
        setFinished(done);
      }
      if (idx >= 0) {
        const el = lineRefs.current[idx];
        el?.style.setProperty("--p", `${(lineProgress(lines[idx], ms) * 100).toFixed(2)}%`);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [lines]);

  // Keep the current (or upcoming) line centered
  useEffect(() => {
    const target = lineRefs.current[Math.max(0, active === -1 ? 0 : active)];
    const box = containerRef.current;
    if (!target || !box) return;
    const top = target.offsetTop - box.clientHeight / 2 + target.clientHeight / 2;
    box.scrollTo({ top, behavior: "smooth" });
  }, [active]);

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative overflow-hidden [mask-image:linear-gradient(to_bottom,transparent,black_18%,black_82%,transparent)]",
        className,
      )}
    >
      <div className="py-[40%] text-center">
        {lines.map((line, i) => {
          const isActive = i === active;
          const isPast = i < active;
          const isNext = i === active + 1;
          return (
            <div key={i}>
              {isNext && countdown !== null && (
                <div aria-hidden className="mb-2 flex justify-center gap-2">
                  {[3, 2, 1].map((n) => (
                    <span
                      key={n}
                      className={cn(
                        "size-3 rounded-full transition-colors",
                        n <= countdown ? "bg-accent glow" : "bg-border",
                      )}
                    />
                  ))}
                </div>
              )}
              <p
                className={cn(
                  "mx-auto max-w-4xl px-4 py-2 font-bold leading-tight tracking-tight transition-all duration-300",
                  isActive
                    ? "text-3xl sm:text-5xl"
                    : isPast
                      ? "text-xl text-muted/40 sm:text-3xl"
                      : isNext
                        ? "text-2xl text-text/80 sm:text-4xl"
                        : "text-xl text-text/40 sm:text-3xl",
                )}
              >
                <span
                  ref={(el) => {
                    lineRefs.current[i] = el;
                  }}
                  className={cn("inline-block", isActive && "karaoke-fill")}
                >
                  {line.text}
                </span>
              </p>
            </div>
          );
        })}
        {finished && <p className="mt-6 text-2xl text-accent">{labels.end}</p>}
      </div>
      {active === -1 && countdown === null && !finished && (
        <p className="pointer-events-none absolute inset-x-0 top-6 text-center text-sm uppercase tracking-[0.3em] text-muted">
          {labels.getReady}
        </p>
      )}
    </div>
  );
}
