"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/components/ui";
import { activeWordFills, countdownTo, findActiveLine, splitWords, type LyricLine } from "@/lib/domain/lyrics";

/**
 * Scrolling karaoke lyrics driven by `getMs` (playback position incl. offset).
 * Runs its own requestAnimationFrame loop; React re-renders only when the active
 * line or countdown changes. The fill is applied per WORD (CSS variable --p on each
 * word), so a line that wraps onto two rows never lights up the second row early.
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
  const lineRefs = useRef<(HTMLParagraphElement | null)[]>([]);
  const getMsRef = useRef(getMs);
  getMsRef.current = getMs;
  const words = useMemo(() => lines.map((l) => splitWords(l.text)), [lines]);

  useEffect(() => {
    let raf = 0;
    let lastActive = -2;
    let lastCountdown: number | null = -1;
    let lastFinished = false;
    let lastFills = "";
    const step = () => {
      const ms = getMsRef.current();
      const idx = findActiveLine(lines, ms);
      if (idx !== lastActive) {
        lastActive = idx;
        lastFills = "";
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
        const fills = activeWordFills(lines[idx], ms);
        const key = fills.map((f) => f.toFixed(3)).join(",");
        if (key !== lastFills) {
          // The word spans of a newly active line only exist after React re-renders it. Painting before that
          // (and remembering the key) left the line unfilled while playback was paused, because the key never
          // changed again. Only remember the key once every word span has actually been painted.
          const spans = lineRefs.current[idx]?.querySelectorAll<HTMLSpanElement>("[data-w]");
          if (spans && spans.length === fills.length) {
            spans.forEach((el, i) => el.style.setProperty("--p", `${((fills[i] ?? 0) * 100).toFixed(1)}%`));
            lastFills = key;
          }
        }
      }
    };
    const tick = () => {
      try {
        step();
      } catch {
        /* keep animating even if one frame fails */
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [lines]);

  // Keep the current (or upcoming) line centered, also after full screen changes the size of everything
  useEffect(() => {
    const box = containerRef.current;
    if (!box) return;
    const center = (smooth: boolean) => {
      const target = lineRefs.current[Math.max(0, active)];
      if (!target) return;
      const top = target.offsetTop - box.clientHeight / 2 + target.clientHeight / 2;
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      box.scrollTo({ top, behavior: smooth && !reduce ? "smooth" : "auto" });
    };
    center(true);
    // Lines also change size as they become sung. After a jump (seek, joining mid-song) that is every line above,
    // so the first scroll lands far off: aim again once the sizes have settled.
    let settle: ReturnType<typeof setTimeout>;
    const aimAgain = (ms: number) => {
      clearTimeout(settle);
      settle = setTimeout(() => center(true), ms);
    };
    const onSettled = () => aimAgain(60);
    aimAgain(450); // in case no size transition runs at all
    box.addEventListener("transitionend", onSettled);
    let first = true; // a new observer reports the current size at once
    const watcher = new ResizeObserver(() => {
      if (!first) center(false);
      first = false;
    });
    watcher.observe(box);
    return () => {
      clearTimeout(settle);
      box.removeEventListener("transitionend", onSettled);
      watcher.disconnect();
    };
  }, [active, lines]);

  return (
    <div className={cn("lyrics relative font-lyrics text-stage-text", className)}>
      <div ref={containerRef} className="relative h-full overflow-hidden [mask-image:linear-gradient(to_bottom,transparent,black_15%,black_85%,transparent)]">
        <div className="lyrics-lines px-3 py-[30vh] text-center sm:px-6">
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
                        className={cn("size-3 rounded-full transition-colors", n <= countdown ? "bg-[var(--color-lyric-fill)]" : "bg-stage-text/20")}
                      />
                    ))}
                  </div>
                )}
                <p
                  ref={(el) => {
                    lineRefs.current[i] = el;
                  }}
                  className={cn(
                    "mx-auto max-w-5xl py-2 font-bold leading-snug tracking-tight text-balance transition-[color,font-size,opacity] duration-300",
                    isActive
                      ? "lyric-active text-3xl sm:text-4xl lg:text-5xl"
                      : isPast
                        ? "lyric-past text-lg font-semibold text-stage-text/65 sm:text-2xl"
                        : isNext
                          ? "lyric-next text-xl text-stage-text/90 sm:text-3xl lg:text-4xl"
                          : "lyric-future text-lg font-semibold text-stage-text/72 sm:text-2xl lg:text-3xl",
                  )}
                >
                  {isActive
                    ? words[i].map((w, j) => (
                        <span key={j} data-w className="karaoke-word">
                          {w.text}
                        </span>
                      ))
                    : line.text}
                </p>
              </div>
            );
          })}
          {finished && <p className="mt-6 text-2xl text-[var(--color-lyric-fill)]">{labels.end}</p>}
        </div>
      </div>
      {/* Outside the scroller: its edge fade (and scroll position) made this line unreadable. */}
      {active === -1 && countdown === null && !finished && (
        <p className="pointer-events-none absolute inset-x-0 top-6 text-center text-sm font-semibold tracking-wide text-stage-text/85">
          {labels.getReady}
        </p>
      )}
    </div>
  );
}
