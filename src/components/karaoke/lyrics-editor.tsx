"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button, Card, CardTitle, Textarea, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import { formatTime, parseLyrics, toLrc, type LyricLine } from "@/lib/domain/lyrics";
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
          <ol ref={listRef} className="max-h-80 space-y-1 overflow-y-auto rounded-md border border-border p-2">
            {lines.map((l, i) => (
              <li
                key={i}
                data-idx={i}
                className={cn(
                  "flex gap-3 rounded px-2 py-1 text-sm",
                  i === nextIdx && "bg-accent/10 ring-1 ring-accent/50",
                  l.startMs === null && i !== nextIdx && "text-muted",
                )}
              >
                <span className="w-16 shrink-0 font-mono text-xs text-muted">{l.startMs === null ? "--:--.--" : formatTime(l.startMs)}</span>
                <span>{l.text}</span>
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
