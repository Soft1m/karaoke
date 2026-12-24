"use client";
import { useEffect, useRef, useState } from "react";
import { Button, cn, Icon } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { findActiveLine, formatTime, parseTimeInput, retimeLine, type LyricLine } from "@/lib/domain/lyrics";

/** New start for a line; its word timings move with it. */
function moveTo(line: LyricLine, ms: number): LyricLine {
  const old = line.startMs;
  if (old === null) return { ...line, startMs: Math.max(0, Math.round(ms)), words: [] };
  return retimeLine(line, (at) => at + ms - old);
}

/**
 * Editable list of lyric lines with times in TRACK time.
 * - type a time (mm:ss.xx), ±0.1 s, timer button = current player moment
 * - "Next line ⏎" / Space stamps the highlighted line and moves on
 * - optional: changing one line shifts all following lines by the same delta
 */
export function LinesEditor({
  lines,
  onChange,
  getNow,
  t,
  className,
}: {
  lines: LyricLine[];
  onChange: (lines: LyricLine[]) => void;
  getNow: () => number;
  t: Dictionary["lyricsEditor"];
  className?: string;
}) {
  const [shiftFollowing, setShiftFollowing] = useState(true);
  const [cursor, setCursor] = useState(() => Math.max(0, lines.findIndex((l) => l.startMs === null)));
  const [playing, setPlaying] = useState(-1);
  const listRef = useRef<HTMLOListElement>(null);
  const linesRef = useRef(lines);
  linesRef.current = lines;

  // Highlight the line that is playing right now
  useEffect(() => {
    const id = setInterval(() => {
      try {
        setPlaying(findActiveLine(linesRef.current, getNow()));
      } catch {
        /* player not ready */
      }
    }, 200);
    return () => clearInterval(id);
  }, [getNow]);

  const setTime = (i: number, ms: number | null) => {
    const old = lines[i].startMs;
    const delta = old !== null && ms !== null ? ms - old : 0;
    onChange(
      lines.map((l, j) => {
        if (j === i) return ms === null ? { ...l, startMs: null, endMs: null, words: [] } : moveTo(l, ms);
        if (shiftFollowing && delta && j > i && l.startMs !== null) return moveTo(l, l.startMs + delta);
        return l;
      }),
    );
  };

  const stamp = () => {
    if (cursor >= lines.length) return;
    const now = Math.round(getNow());
    // stamping never shifts following lines — it's sequential
    onChange(lines.map((l, j) => (j === cursor ? moveTo(l, now) : l)));
    setCursor((c) => Math.min(lines.length, c + 1));
  };
  const stampRef = useRef(stamp);
  stampRef.current = stamp;
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.code === "Enter" && !(ev.target as HTMLElement)?.closest("textarea, input, select, button, a, [role=radio], [role=slider], [contenteditable]")) {
        ev.preventDefault();
        stampRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    listRef.current?.querySelector(`[data-idx="${cursor}"]`)?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [cursor]);

  return (
    <div className={cn("flex min-h-0 flex-col gap-2", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={stamp} disabled={cursor >= lines.length}>
          {t.nextLine}
        </Button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={shiftFollowing} onChange={(e) => setShiftFollowing(e.target.checked)} />
          {t.shiftFollowing}
        </label>
      </div>
      <ol ref={listRef} className="min-h-0 flex-1 space-y-1 overflow-y-auto rounded-md border border-border p-2">
        {lines.map((l, i) => (
          <li
            key={i}
            data-idx={i}
            onClick={() => setCursor(i)}
            className={cn(
              "flex flex-wrap items-center gap-1.5 rounded px-1.5 py-1 text-sm max-sm:gap-2 max-sm:py-2 sm:flex-nowrap",
              i === cursor && "ring-1 ring-accent/60",
              i === playing && "bg-accent/10",
            )}
          >
            <TimeInput value={l.startMs} onCommit={(ms) => setTime(i, ms)} label={t.timeLabel} />
            <SmallBtn label={`−0.1 ${t.seconds}`} onClick={() => l.startMs !== null && setTime(i, l.startMs - 100)}>
              −.1
            </SmallBtn>
            <SmallBtn label={`+0.1 ${t.seconds}`} onClick={() => l.startMs !== null && setTime(i, l.startMs + 100)}>
              +.1
            </SmallBtn>
            <SmallBtn label={t.setFromPlayer} onClick={() => setTime(i, getNow())}>
              <Icon name="timer" size={14} />
            </SmallBtn>
            <input
              value={l.text}
              onChange={(ev) => onChange(lines.map((x, j) => (j === i ? { ...x, text: ev.target.value } : x)))}
              maxLength={300}
              aria-label={t.lineText}
              className="h-8 min-w-0 flex-1 rounded border border-transparent bg-transparent px-2 hover:border-border focus:border-accent focus:outline-none max-sm:h-11 max-sm:basis-full max-sm:border-border"
            />
          </li>
        ))}
      </ol>
    </div>
  );
}

function SmallBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="h-8 shrink-0 rounded border border-border px-1.5 font-mono text-xs hover:border-accent/60 max-sm:h-11 max-sm:min-w-11"
    >
      {children}
    </button>
  );
}

/** mm:ss.xx text field that commits on blur / Enter; empty = no timing. */
function TimeInput({ value, onCommit, label }: { value: number | null; onCommit: (ms: number | null) => void; label: string }) {
  const [text, setText] = useState(value === null ? "" : formatTime(value));
  const [invalid, setInvalid] = useState(false);
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    setText(value === null ? "" : formatTime(value));
    setInvalid(false);
  }
  const commit = () => {
    if (text.trim() === "") return onCommit(null);
    const ms = parseTimeInput(text);
    if (ms === null) return setInvalid(true);
    setInvalid(false);
    if (ms !== value) onCommit(ms);
  };
  return (
    <input
      value={text}
      onChange={(ev) => setText(ev.target.value)}
      onBlur={commit}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          commit();
        }
      }}
      placeholder="--:--.--"
      aria-label={label}
      aria-invalid={invalid}
      inputMode="decimal"
      className={cn(
        "h-8 w-[5.5rem] shrink-0 rounded border bg-bg/60 px-1.5 text-center font-mono text-xs focus:border-accent focus:outline-none max-sm:h-11 max-sm:w-[6.5rem]",
        invalid ? "border-danger" : "border-border",
      )}
    />
  );
}
