"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button, Card, CardTitle, Textarea, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import { formatTime, parseLyrics, parseTimeInput, toLrc, type LyricLine } from "@/lib/domain/lyrics";
import { deleteLyricsAction, saveManualLyrics } from "@/app/karaoke/[id]/actions";
import { useManualClock, useYouTubePlayer } from "./youtube";

/**
 * Fallback for songs LRCLIB doesn't have: paste text (or LRC), then tap a button
 * at the start of each line while the track plays.
 */
export function LyricsEditor({
  performanceId,
  videoId,
  initialLines,
  t,
}: {
  performanceId: string;
  videoId: string | null;
  initialLines: LyricLine[] | null;
  t: Dictionary;
}) {
  const e = t.lyricsEditor;
  const [text, setText] = useState(initialLines ? toLrc(initialLines) : "");
  const [lines, setLines] = useState<LyricLine[]>(initialLines ?? []);
  const [cursor, setCursor] = useState(() => (initialLines ?? []).findIndex((l) => l.startMs === null));
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const mountRef = useRef<HTMLDivElement>(null);
  const yt = useYouTubePlayer(mountRef, videoId);
  const manual = useManualClock();
  const clock = videoId && yt.status !== "error" ? yt.clock : manual.clock;

  const timedCount = lines.filter((l) => l.startMs !== null).length;
  const [shiftFollowing, setShiftFollowing] = useState(true);

  /** Set a line's time; optionally move all following timed lines by the same delta. */
  const setLineTime = (i: number, ms: number | null) => {
    setSaved(false);
    setLines((ls) => {
      const old = ls[i].startMs;
      const delta = old !== null && ms !== null ? ms - old : 0;
      return ls.map((l, j) => {
        if (j === i) return { ...l, startMs: ms === null ? null : Math.max(0, ms), words: [] };
        if (shiftFollowing && delta && j > i && l.startMs !== null) return { ...l, startMs: Math.max(0, l.startMs + delta), words: [] };
        return l;
      });
    });
  };
  const setLineText = (i: number, text: string) => {
    setSaved(false);
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, text } : l)));
  };
  const nextIdx = cursor === -1 ? lines.length : cursor;

  const stamp = () => {
    if (nextIdx >= lines.length) return;
    const ms = Math.round(clock.getMs());
    setLines((ls) => ls.map((l, i) => (i === nextIdx ? { ...l, startMs: ms } : l)));
    setCursor(nextIdx + 1 >= lines.length ? -1 : nextIdx + 1);
    setSaved(false);
  };
  const undo = () => {
    const prev = Math.max(0, (cursor === -1 ? lines.length : cursor) - 1);
    setLines((ls) => ls.map((l, i) => (i === prev ? { ...l, startMs: null } : l)));
    setCursor(prev);
  };

  const stampRef = useRef(stamp);
  stampRef.current = stamp;
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.code === "Space" || ev.code === "Enter") && !(ev.target as HTMLElement)?.closest("textarea, input")) {
        ev.preventDefault();
        stampRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${nextIdx}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [nextIdx]);

  return (
    <div className="space-y-6">
      <Link href={`/karaoke/${performanceId}`} className="text-sm text-muted hover:text-text">
        {e.back}
      </Link>
      <p className="text-sm text-muted">{e.rightsNote}</p>

      <Card className="space-y-3">
        <CardTitle>{e.paste}</CardTitle>
        <Textarea rows={8} value={text} onChange={(ev) => setText(ev.target.value)} className="font-mono text-sm" />
        <p className="text-xs text-muted">{e.pasteHint}</p>
        <Button
          variant="secondary"
          onClick={() => {
            const parsed = parseLyrics(text);
            setLines(parsed);
            setCursor(parsed.findIndex((l) => l.startMs === null));
            setSaved(false);
          }}
        >
          {e.parse}
        </Button>
      </Card>

      {lines.length > 0 && (
        <Card className="space-y-4">
          <CardTitle>{e.tapTitle}</CardTitle>
          <p className="text-sm text-muted">{e.tapHint}</p>
          {videoId && (
            <div className="relative mx-auto aspect-video max-w-xl overflow-hidden rounded-md bg-black">
              <div ref={mountRef} className="absolute inset-0 [&>iframe]:h-full [&>iframe]:w-full" />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => clock.play()}>
              ▶
            </Button>
            <Button variant="secondary" onClick={() => clock.pause()}>
              ⏸
            </Button>
            <Button size="lg" onClick={stamp} disabled={nextIdx >= lines.length}>
              {e.nextLine}
            </Button>
            <Button variant="ghost" onClick={undo} disabled={timedCount === 0}>
              {e.undo}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setLines((ls) => ls.map((l) => ({ ...l, startMs: null, words: [] })));
                setCursor(0);
                clock.seekMs(0);
              }}
            >
              {e.reset}
            </Button>
            <span className="ml-auto text-sm text-muted">{format(e.progress, { done: timedCount, total: lines.length })}</span>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={shiftFollowing} onChange={(ev) => setShiftFollowing(ev.target.checked)} />
            {e.shiftFollowing}
          </label>
          <ol ref={listRef} className="max-h-[28rem] space-y-1 overflow-y-auto rounded-md border border-border p-2">
            {lines.map((l, i) => (
              <li
                key={i}
                data-idx={i}
                className={cn(
                  "flex flex-wrap items-center gap-1.5 rounded px-1.5 py-1 text-sm sm:flex-nowrap",
                  i === nextIdx && "bg-accent/10 ring-1 ring-accent/50",
                )}
              >
                <TimeInput value={l.startMs} onCommit={(ms) => setLineTime(i, ms)} label={e.timeLabel} />
                <button
                  type="button"
                  className="h-8 rounded border border-border px-1.5 font-mono text-xs hover:border-accent/60"
                  onClick={() => l.startMs !== null && setLineTime(i, l.startMs - 100)}
                  aria-label="-0.1 s"
                >
                  −.1
                </button>
                <button
                  type="button"
                  className="h-8 rounded border border-border px-1.5 font-mono text-xs hover:border-accent/60"
                  onClick={() => l.startMs !== null && setLineTime(i, l.startMs + 100)}
                  aria-label="+0.1 s"
                >
                  +.1
                </button>
                <button
                  type="button"
                  className="h-8 rounded border border-border px-1.5 text-xs hover:border-accent/60"
                  onClick={() => {
                    setLineTime(i, Math.round(clock.getMs()));
                    setCursor(i + 1 >= lines.length ? -1 : i + 1);
                  }}
                  title={e.setFromPlayer}
                  aria-label={e.setFromPlayer}
                >
                  ⏱
                </button>
                <input
                  value={l.text}
                  onChange={(ev) => setLineText(i, ev.target.value)}
                  maxLength={300}
                  aria-label={e.lineText}
                  className="h-8 min-w-0 flex-1 rounded border border-transparent bg-transparent px-2 hover:border-border focus:border-accent focus:outline-none"
                />
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="lg"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await saveManualLyrics(performanceId, lines, 0);
                  setSaved(r.ok);
                })
              }
            >
              {e.save}
            </Button>
            {saved && <span className="text-sm text-success">{e.saved}</span>}
            <Button
              variant="ghost"
              className="ml-auto text-danger"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  await deleteLyricsAction(performanceId);
                  setLines([]);
                  setText("");
                })
              }
            >
              {e.delete}
            </Button>
          </div>
        </Card>
      )}
    </div>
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
    onCommit(ms);
  };
  return (
    <input
      value={text}
      onChange={(ev) => setText(ev.target.value)}
      onBlur={commit}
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
        "h-8 w-[5.5rem] shrink-0 rounded border bg-bg/60 px-1.5 text-center font-mono text-xs focus:border-accent focus:outline-none",
        invalid ? "border-danger" : "border-border",
      )}
    />
  );
}
