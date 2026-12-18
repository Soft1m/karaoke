"use client";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { Button, Card, CardTitle, Textarea, Icon } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import { parseLyrics, toLrc, type LyricLine } from "@/lib/domain/lyrics";
import { deleteLyricsAction, saveManualLyrics } from "@/app/karaoke/[id]/actions";
import { useManualClock, useYouTubePlayer } from "./youtube";
import { LinesEditor } from "./lines-editor";

/** Paste your own lyrics (text or LRC) for songs without synced lyrics, then time them. */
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
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const mountRef = useRef<HTMLDivElement>(null);
  const yt = useYouTubePlayer(mountRef, videoId);
  const manual = useManualClock();
  const clock = videoId && yt.status !== "error" ? yt.clock : manual.clock;
  const timed = lines.filter((l) => l.startMs !== null).length;

  return (
    <div className="space-y-6">
      <Link href={`/karaoke/${performanceId}`} className="text-sm text-muted hover:text-text">
        {e.back}
      </Link>
      <p className="text-sm text-muted">{e.rightsNote}</p>

      <Card className="space-y-3">
        <CardTitle id="lyrics-paste-title">{e.paste}</CardTitle>
        <Textarea aria-labelledby="lyrics-paste-title" aria-describedby="lyrics-paste-hint" rows={8} value={text} onChange={(ev) => setText(ev.target.value)} className="font-mono text-sm" />
        <p id="lyrics-paste-hint" className="text-xs text-muted">{e.pasteHint}</p>
        <Button
          variant="secondary"
          onClick={() => {
            setLines(parseLyrics(text));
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
          <div className="flex gap-2">
            <Button variant="secondary" aria-label={t.karaoke.play} onClick={() => clock.play()}>
              <Icon name="play" />
            </Button>
            <Button variant="secondary" aria-label={t.karaoke.pause} onClick={() => clock.pause()}>
              <Icon name="pause" />
            </Button>
            <span className="ml-auto self-center text-sm text-muted">{format(e.progress, { done: timed, total: lines.length })}</span>
          </div>
          <LinesEditor
            lines={lines}
            onChange={(l) => {
              setLines(l);
              setSaved(false);
            }}
            getNow={() => clock.getMs()}
            t={e}
            className="h-[28rem]"
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="lg"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await saveManualLyrics(performanceId, lines);
                  setSaved(r.ok);
                })
              }
            >
              {e.save}
            </Button>
            {saved && <span className="text-sm text-success">{e.saved}</span>}
            <Button
              variant="danger"
              className="ml-auto"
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
