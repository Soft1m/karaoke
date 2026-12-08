"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Badge, Button, Checkbox, Input, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import { formatTime, syncLevel, type LyricLine } from "@/lib/domain/lyrics";
import type { LrclibCandidate } from "@/lib/lyrics/match";
import {
  autoImportLyrics,
  importLyricsCandidate,
  searchLyricsCandidates,
  setOffsetAction,
  setVideoHasLyricsAction,
} from "@/app/karaoke/[id]/actions";
import { useManualClock, useYouTubePlayer } from "./youtube";
import { LyricsView } from "./lyrics-view";

const OFFSET_LIMIT = 300_000; // ±5 min, matches the DB constraint

type Props = {
  performanceId: string;
  videoId: string | null;
  trackUrl: string;
  songTitle: string;
  artist: string;
  initialLines: LyricLine[] | null;
  initialOffsetMs: number;
  initialSourceTitle: string | null;
  initialVideoHasLyrics: boolean;
  t: Dictionary["karaoke"];
};

export function KaraokeStage(props: Props) {
  const { performanceId, videoId, trackUrl, t } = props;
  const stageRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const yt = useYouTubePlayer(mountRef, videoId);
  const manual = useManualClock();
  const clock = videoId && yt.status !== "error" ? yt.clock : manual.clock;

  const [lines, setLines] = useState<LyricLine[] | null>(props.initialLines?.length ? props.initialLines : null);
  const [sourceTitle, setSourceTitle] = useState(props.initialSourceTitle);
  const [offsetMs, setOffsetMs] = useState(props.initialOffsetMs);
  const [videoHasLyrics, setVideoHasLyrics] = useState(props.initialVideoHasLyrics);
  const [lyricsState, setLyricsState] = useState<"idle" | "searching" | "notFound">("idle");
  const [pickerOpen, setPickerOpen] = useState(false);
  const offsetRef = useRef(offsetMs);
  offsetRef.current = offsetMs;

  // --- Auto-import lyrics from LRCLIB on first visit -------------------------------------
  const triedAuto = useRef(false);
  useEffect(() => {
    if (lines || videoHasLyrics || triedAuto.current) return;
    if (videoId && yt.status === "loading") return; // wait for the duration (better match)
    triedAuto.current = true;
    setLyricsState("searching");
    autoImportLyrics(performanceId, yt.duration ? Math.round(yt.duration / 1000) : undefined).then((r) => {
      if (r.ok) {
        setLines(r.lines);
        setSourceTitle(r.sourceTitle);
        setLyricsState("idle");
      } else setLyricsState("notFound");
    });
  }, [lines, videoHasLyrics, videoId, yt.status, yt.duration, performanceId]);

  // --- Timing offset (debounced save) --------------------------------------------------------
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nudge = (delta: number) => {
    setOffsetTo(offsetRef.current + delta);
  };
  const setOffsetTo = (value: number) => {
    const next = Math.round(Math.max(-OFFSET_LIMIT, Math.min(OFFSET_LIMIT, value)));
    offsetRef.current = next;
    setOffsetMs(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => setOffsetAction(performanceId, next), 700);
  };

  const getMs = useCallback(() => clock.getMs() + offsetRef.current, [clock]);

  // --- Progress bar written directly (no re-render per frame) --------------------------------
  const barRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      try {
        const ms = clock.getMs();
        const dur = clock.durationMs();
        if (barRef.current) barRef.current.style.width = dur ? `${Math.min(100, (ms / dur) * 100)}%` : "0%";
        if (timeRef.current) timeRef.current.textContent = `${formatTime(ms).slice(0, 5)}${dur ? ` / ${formatTime(dur).slice(0, 5)}` : ""}`;
      } catch {
        /* player not ready */
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [clock]);

  // Space = play/pause (when not typing)
  const playing = videoId && yt.status !== "error" ? yt.status === "playing" || yt.status === "buffering" : manual.running;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || (e.target as HTMLElement)?.closest("input, textarea, button")) return;
      e.preventDefault();
      if (playing) clock.pause();
      else clock.play();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, clock]);

  const [, startToggle] = useTransition();
  const toggleVideoLyrics = (value: boolean) => {
    setVideoHasLyrics(value);
    startToggle(() => {
      setVideoHasLyricsAction(performanceId, value);
    });
  };

  const showLyrics = !videoHasLyrics;
  const timed = lines ? syncLevel(lines) !== "none" : false;
  const embedBlocked = yt.status === "error" && (yt.errorCode === 101 || yt.errorCode === 150 || yt.errorCode === 100);

  return (
    <div ref={stageRef} className="karaoke-stage space-y-4 bg-bg">
      <div className={cn("grid gap-4", showLyrics && "lg:grid-cols-[minmax(0,26rem)_1fr]")}>
        {/* Player */}
        <div className="space-y-3">
          {videoId ? (
            <div
              className={cn(
                "relative overflow-hidden rounded-lg border border-border bg-black",
                showLyrics ? "aspect-video" : "mx-auto aspect-video w-full max-w-5xl",
              )}
            >
              <div ref={mountRef} className="absolute inset-0 [&>iframe]:h-full [&>iframe]:w-full" />
              {yt.status === "loading" && (
                <p className="absolute inset-0 flex items-center justify-center text-sm text-muted">{t.loadingPlayer}</p>
              )}
            </div>
          ) : (
            <div className="space-y-2 rounded-lg border border-border p-4 text-sm">
              <p className="text-muted">{t.noYoutube}</p>
              <a href={trackUrl} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                {t.openTrack} ↗
              </a>
            </div>
          )}
          {embedBlocked && (
            <div className="space-y-2 rounded-lg border border-warning/50 bg-warning/5 p-3 text-sm">
              <p>{t.embedBlocked}</p>
              <a href={trackUrl} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                {t.openTrack} ↗
              </a>
            </div>
          )}

          {/* Transport */}
          <div className="space-y-2 rounded-lg border border-border bg-surface/80 p-3">
            <div
              className="h-2 cursor-pointer overflow-hidden rounded-full bg-border"
              onClick={(e) => {
                const dur = clock.durationMs();
                if (!dur) return;
                const r = e.currentTarget.getBoundingClientRect();
                clock.seekMs(((e.clientX - r.left) / r.width) * dur);
              }}
            >
              <div ref={barRef} className="h-full bg-[image:var(--gradient-brand)]" style={{ width: "0%" }} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={() => (playing ? clock.pause() : clock.play())} disabled={!!videoId && yt.status === "loading" && !embedBlocked}>
                {playing ? `⏸ ${t.pause}` : `▶ ${t.play}`}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => clock.seekMs(0)}>
                ⏮ {t.restart}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => (document.fullscreenElement ? document.exitFullscreen() : stageRef.current?.requestFullscreen())}
              >
                ⛶ {t.fullscreen}
              </Button>
              <span ref={timeRef} className="ml-auto font-mono text-sm text-muted">
                00:00
              </span>
            </div>
            {(!videoId || embedBlocked) && <p className="text-xs text-muted">{t.manualClock}: ▶</p>}
          </div>

          {/* Settings */}
          <div className="space-y-3 rounded-lg border border-border bg-surface/80 p-3 text-sm">
            <div>
              <Checkbox label={t.videoHasLyrics} checked={videoHasLyrics} onChange={(e) => toggleVideoLyrics(e.target.checked)} />
              <p className="pl-8 text-xs text-muted">{t.videoHasLyricsHint}</p>
            </div>
            {showLyrics && lines && timed && (
              <div className="space-y-2">
                <p className="font-medium">{t.offset}</p>
                <Button
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    const first = lines.find((l) => l.startMs !== null);
                    if (first?.startMs != null) setOffsetTo(first.startMs - clock.getMs());
                  }}
                >
                  🎯 {t.syncFirstLine}
                </Button>
                <p className="text-xs text-muted">{t.syncFirstLineHint}</p>
                <div className="flex items-center justify-between gap-1">
                  <Button size="sm" variant="secondary" onClick={() => nudge(-1000)} aria-label={`${t.later} 1 s`}>
                    −1 s
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => nudge(-250)} aria-label={`${t.later} 0.25 s`}>
                    −¼
                  </Button>
                  <span className="min-w-16 text-center font-mono">
                    {offsetMs > 0 ? "+" : ""}
                    {(offsetMs / 1000).toFixed(2)} s
                  </span>
                  <Button size="sm" variant="secondary" onClick={() => nudge(250)} aria-label={`${t.earlier} 0.25 s`}>
                    +¼
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => nudge(1000)} aria-label={`${t.earlier} 1 s`}>
                    +1 s
                  </Button>
                </div>
                <p className="text-xs text-muted">{t.offsetHint}</p>
              </div>
            )}
            {showLyrics && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {sourceTitle && <span className="text-xs text-muted">{format(t.lyricsFound, { title: sourceTitle })}</span>}
                <button type="button" className="text-xs text-accent hover:underline" onClick={() => setPickerOpen((o) => !o)}>
                  {lines ? t.wrongLyrics : t.chooseLyrics}
                </button>
                <Link href={`/karaoke/${performanceId}/lyrics`} className="text-xs text-muted hover:text-text">
                  {lines ? t.editLyrics : t.addManually}
                </Link>
              </div>
            )}
            <p className="text-xs text-muted">{t.discordTip}</p>
          </div>

          {pickerOpen && (
            <LyricsPicker
              performanceId={performanceId}
              defaultQuery={`${props.artist} ${props.songTitle}`}
              t={t}
              onPicked={(newLines, title) => {
                setLines(newLines);
                setSourceTitle(title);
                setPickerOpen(false);
                setLyricsState("idle");
              }}
            />
          )}
        </div>

        {/* Lyrics */}
        {showLyrics && (
          <div className="min-h-[50vh] rounded-lg border border-accent/30 bg-[radial-gradient(ellipse_at_center,rgb(109_108_247/0.12),transparent_70%)] lg:min-h-[70vh]">
            {lines && timed ? (
              <LyricsView lines={lines} getMs={getMs} labels={{ getReady: t.getReady, end: t.end }} className="h-[50vh] lg:h-[70vh]" />
            ) : lines ? (
              <div className="h-[50vh] space-y-3 overflow-y-auto p-6 text-center lg:h-[70vh]">
                <p className="text-sm text-warning">{t.notTimed}</p>
                {lines.map((l, i) => (
                  <p key={i} className="text-2xl font-semibold">
                    {l.text}
                  </p>
                ))}
              </div>
            ) : (
              <div className="flex h-[50vh] flex-col items-center justify-center gap-3 p-6 text-center lg:h-[70vh]">
                {lyricsState === "searching" ? (
                  <p className="animate-pulse text-muted">{t.findingLyrics}</p>
                ) : lyricsState === "notFound" ? (
                  <>
                    <p className="text-muted">{t.lyricsNotFound}</p>
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button size="sm" onClick={() => setPickerOpen(true)}>
                        {t.chooseLyrics}
                      </Button>
                      <Link href={`/karaoke/${performanceId}/lyrics`} className="inline-flex h-9 items-center rounded-md border border-border px-3 text-sm">
                        {t.addManually}
                      </Link>
                    </div>
                  </>
                ) : (
                  <p className="text-muted">{t.loadingPlayer}</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function LyricsPicker({
  performanceId,
  defaultQuery,
  t,
  onPicked,
}: {
  performanceId: string;
  defaultQuery: string;
  t: Dictionary["karaoke"];
  onPicked: (lines: LyricLine[], title: string) => void;
}) {
  const [query, setQuery] = useState(defaultQuery);
  const [results, setResults] = useState<LrclibCandidate[] | null>(null);
  const [pending, start] = useTransition();

  const search = () =>
    start(async () => {
      const r = await searchLyricsCandidates(performanceId, query);
      setResults(r.ok ? r.candidates : []);
    });

  useEffect(() => {
    search();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once with the default query
  }, []);

  return (
    <div className="space-y-3 rounded-lg border border-accent/40 bg-surface p-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.searchLyrics} className="h-9 text-sm" />
        <Button size="sm" type="submit" disabled={pending}>
          {t.search}
        </Button>
      </form>
      {results === null || pending ? (
        <p className="animate-pulse text-sm text-muted">{t.findingLyrics}</p>
      ) : results.length === 0 ? (
        <p className="text-sm text-muted">{t.noResults}</p>
      ) : (
        <ul className="max-h-72 space-y-1 overflow-y-auto">
          {results.map((c) => (
            <li key={c.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-surface-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{c.title}</p>
                <p className="truncate text-xs text-muted">
                  {c.artist}
                  {c.album ? ` · ${c.album}` : ""} · {formatTime(c.durationSec * 1000).slice(0, 5)}
                </p>
              </div>
              <Badge tone={c.synced ? "success" : "neutral"}>{c.synced ? t.synced : t.plainOnly}</Badge>
              <Button
                size="sm"
                variant="secondary"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await importLyricsCandidate(performanceId, c.id);
                    if (r.ok) onPicked(r.lines, r.sourceTitle);
                  })
                }
              >
                {t.use}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
