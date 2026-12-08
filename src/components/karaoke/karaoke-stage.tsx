"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Badge, Button, Checkbox, Input, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import {
  durationMatch,
  formatTime,
  solveTiming,
  syncLevel,
  syncTargetLine,
  type DurationMatch,
  type LyricLine,
  type SyncAnchor,
} from "@/lib/domain/lyrics";
import type { LrclibCandidate } from "@/lib/lyrics/match";
import {
  autoImportLyrics,
  changeTrackAction,
  chooseTrackAction,
  findTracksAction,
  importLyricsCandidate,
  searchLyricsCandidates,
  setTimingAction,
  setVideoHasLyricsAction,
} from "@/app/karaoke/[id]/actions";
import { useManualClock, useYouTubePlayer } from "./youtube";
import { LyricsView } from "./lyrics-view";
import { TrackSearch } from "./track-search";

const OFFSET_LIMIT = 300_000; // ±5 min, matches the DB constraint
const mmss = (ms: number) => formatTime(ms).slice(0, 5);

type Props = {
  performanceId: string;
  videoId: string | null;
  trackUrl: string;
  songTitle: string;
  artist: string;
  initialLines: LyricLine[] | null;
  initialOffsetMs: number;
  initialRate: number;
  initialSourceTitle: string | null;
  initialSourceDurationMs: number | null;
  initialVideoHasLyrics: boolean;
  t: Dictionary["karaoke"];
  ts: Dictionary["trackSearch"];
};

const matchTone: Record<DurationMatch, "success" | "warning" | "danger" | "neutral"> = {
  same: "success",
  close: "warning",
  different: "danger",
  unknown: "neutral",
};

export function KaraokeStage(props: Props) {
  const { performanceId, videoId, trackUrl, t } = props;
  const router = useRouter();
  const stageRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const yt = useYouTubePlayer(mountRef, videoId);
  const manual = useManualClock();
  const clock = videoId && yt.status !== "error" ? yt.clock : manual.clock;

  const [lines, setLines] = useState<LyricLine[] | null>(props.initialLines?.length ? props.initialLines : null);
  const [sourceTitle, setSourceTitle] = useState(props.initialSourceTitle);
  const [sourceDurationMs, setSourceDurationMs] = useState(props.initialSourceDurationMs);
  const [offsetMs, setOffsetMs] = useState(props.initialOffsetMs);
  const [videoHasLyrics, setVideoHasLyrics] = useState(props.initialVideoHasLyrics);
  const [lyricsState, setLyricsState] = useState<"idle" | "searching" | "notFound">("idle");
  const [pickerOpen, setPickerOpen] = useState(false);
  const offsetRef = useRef(offsetMs);
  const [rate, setRate] = useState(props.initialRate || 1);
  const rateRef = useRef(rate);
  const [anchors, setAnchors] = useState<SyncAnchor[]>([]);

  // --- Auto-import lyrics from LRCLIB on first visit (matched to the video length) ---------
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
        setSourceDurationMs(r.sourceDurationMs);
        setLyricsState("idle");
      } else setLyricsState("notFound");
    });
  }, [lines, videoHasLyrics, videoId, yt.status, yt.duration, performanceId]);

  // --- Timing: lyrics = rate × track + offset (debounced save) ------------------------------
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const applyTiming = (nextOffset: number, nextRate = rateRef.current) => {
    const o = Math.round(Math.max(-OFFSET_LIMIT, Math.min(OFFSET_LIMIT, nextOffset)));
    offsetRef.current = o;
    rateRef.current = nextRate;
    setOffsetMs(o);
    setRate(nextRate);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => setTimingAction(performanceId, o, nextRate), 700);
  };
  const nudge = (delta: number) => applyTiming(offsetRef.current + delta);
  const resetTempo = () => {
    setAnchors([]);
    applyTiming(offsetRef.current, 1);
  };

  const getMs = useCallback(() => rateRef.current * clock.getMs() + offsetRef.current, [clock]);

  // --- "Sync now": anchors the next line; two anchors far apart also fix the tempo ---------
  const [syncIdx, setSyncIdx] = useState(0);
  useEffect(() => {
    if (!lines) return;
    const id = setInterval(() => {
      try {
        setSyncIdx(syncTargetLine(lines, getMs()));
      } catch {
        /* player not ready */
      }
    }, 250);
    return () => clearInterval(id);
  }, [lines, getMs]);
  const syncNow = () => {
    const target = lines?.[syncIdx];
    if (target?.startMs == null) return;
    const anchor = { trackMs: clock.getMs(), lyricMs: target.startMs };
    // keep the earliest anchor + the newest one
    const next = anchors.length ? [anchors[0], anchor] : [anchor];
    setAnchors(next);
    const solved = solveTiming(next, rateRef.current);
    applyTiming(solved.offsetMs, solved.rate);
  };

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
        if (timeRef.current) timeRef.current.textContent = `${mmss(ms)}${dur ? ` / ${mmss(dur)}` : ""}`;
      } catch {
        /* player not ready */
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [clock]);

  // Space = play/pause (when not typing / not on a button)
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
  const match = durationMatch(yt.duration, sourceDurationMs);
  const ytSearch = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${props.artist} ${props.songTitle} karaoke`)}`;

  return (
    <div ref={stageRef} className="karaoke-stage space-y-4 bg-bg">
      <div className={cn("grid gap-4", showLyrics && "lg:grid-cols-[minmax(0,21rem)_1fr]")}>
        {/* Player + controls */}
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
          </div>

          {/* Timing */}
          {showLyrics && lines && timed && (
            <div className="space-y-2 rounded-lg border border-border bg-surface/80 p-3 text-sm">
              <p className="font-medium">{t.offset}</p>
              <Button size="sm" className="h-auto w-full whitespace-normal py-2 text-left" onClick={syncNow}>
                🎯 {t.syncNow}: «{lines[syncIdx]?.text ?? ""}»
              </Button>
              <p className="text-xs text-muted">{t.syncHint}</p>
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
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
                <span className="text-xs">
                  {t.tempo}: <span className="font-mono">{(rate * 100).toFixed(1)}%</span>
                  {anchors.length === 1 && <span className="text-muted"> · {t.tempoHint}</span>}
                </span>
                {(rate !== 1 || anchors.length > 0) && (
                  <button type="button" className="text-xs text-muted hover:text-text" onClick={resetTempo}>
                    {t.tempoReset}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Lyrics source & version match */}
          <div className="space-y-3 rounded-lg border border-border bg-surface/80 p-3 text-sm">
            <div>
              <Checkbox label={t.videoHasLyrics} checked={videoHasLyrics} onChange={(e) => toggleVideoLyrics(e.target.checked)} />
              <p className="pl-8 text-xs text-muted">{t.videoHasLyricsHint}</p>
            </div>
            {showLyrics && lines && (
              <div className="space-y-1">
                {sourceTitle && <p className="text-xs text-muted">{format(t.lyricsFound, { title: sourceTitle })}</p>}
                {match !== "unknown" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={matchTone[match]}>
                      {match === "same" ? `✅ ${t.versionSame}` : match === "close" ? `≈ ${t.versionClose}` : `⚠ ${t.versionDifferent}`}
                    </Badge>
                    <span className="text-xs text-muted">
                      {format(t.versionLengths, { lyrics: mmss(sourceDurationMs ?? 0), video: mmss(yt.duration) })}
                    </span>
                  </div>
                )}
                {match === "different" && <p className="text-xs text-warning">{t.versionDifferentHint}</p>}
              </div>
            )}
            {showLyrics && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <button type="button" className="text-xs text-accent hover:underline" onClick={() => setPickerOpen((o) => !o)}>
                  {lines ? t.wrongLyrics : t.chooseLyrics}
                </button>
                <Link href={`/karaoke/${performanceId}/lyrics`} className="text-xs text-muted hover:text-text">
                  {lines ? t.editLyrics : t.addManually}
                </Link>
              </div>
            )}
            <TrackChanger
              performanceId={performanceId}
              currentUrl={trackUrl}
              ytSearch={ytSearch}
              hasLyricsToMatch={!!lines && !!sourceDurationMs}
              defaultQuery={`${props.artist} ${props.songTitle}`}
              t={t}
              ts={props.ts}
              onChanged={(hasLyrics) => {
                if (hasLyrics !== undefined) setVideoHasLyrics(hasLyrics);
                router.refresh();
              }}
            />
            <p className="text-xs text-muted">{t.discordTip}</p>
          </div>

          {pickerOpen && (
            <LyricsPicker
              performanceId={performanceId}
              defaultQuery={`${props.artist} ${props.songTitle}`}
              videoDurationMs={yt.duration}
              t={t}
              onPicked={(newLines, title, durMs) => {
                setLines(newLines);
                setSourceTitle(title);
                setSourceDurationMs(durMs);
                setPickerOpen(false);
                setLyricsState("idle");
              }}
            />
          )}
        </div>

        {/* Lyrics */}
        {showLyrics && (
          <div className="min-h-[55vh] rounded-lg border border-accent/30 bg-[radial-gradient(ellipse_at_center,rgb(109_108_247/0.12),transparent_70%)] lg:min-h-[75vh]">
            {lines && timed ? (
              <LyricsView lines={lines} getMs={getMs} labels={{ getReady: t.getReady, end: t.end }} className="h-[55vh] lg:h-[75vh]" />
            ) : lines ? (
              <div className="h-[55vh] space-y-3 overflow-y-auto p-6 text-center lg:h-[75vh]">
                <p className="text-sm text-warning">{t.notTimed}</p>
                {lines.map((l, i) => (
                  <p key={i} className="text-2xl font-semibold">
                    {l.text}
                  </p>
                ))}
              </div>
            ) : (
              <div className="flex h-[55vh] flex-col items-center justify-center gap-3 p-6 text-center lg:h-[75vh]">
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

function TrackChanger({
  performanceId,
  currentUrl,
  ytSearch,
  hasLyricsToMatch,
  defaultQuery,
  t,
  ts,
  onChanged,
}: {
  performanceId: string;
  currentUrl: string;
  ytSearch: string;
  hasLyricsToMatch: boolean;
  defaultQuery: string;
  t: Dictionary["karaoke"];
  ts: Dictionary["trackSearch"];
  onChanged: (hasLyrics?: boolean) => void;
}) {
  const [panel, setPanel] = useState<"none" | "url" | "karaoke" | "match">("none");
  const [url, setUrl] = useState(currentUrl);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toggle = (p: typeof panel) => setPanel((cur) => (cur === p ? "none" : p));
  const pick = (videoUrl: string, hasLyrics: boolean) =>
    start(async () => {
      const r = await chooseTrackAction(performanceId, videoUrl, hasLyrics);
      if (r.ok) {
        setPanel("none");
        onChanged(hasLyrics);
      } else setError(t.changeFailed);
    });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" className="text-xs text-accent hover:underline" onClick={() => toggle("karaoke")}>
          {ts.open}
        </button>
        {hasLyricsToMatch && (
          <button type="button" className="text-xs text-accent hover:underline" onClick={() => toggle("match")}>
            {ts.openMatch}
          </button>
        )}
        <button type="button" className="text-xs text-muted hover:text-text" onClick={() => toggle("url")}>
          {t.changeTrack}
        </button>
        <a href={ytSearch} target="_blank" rel="noopener noreferrer" className="text-xs text-muted hover:text-text">
          {t.findOnYoutube} ↗
        </a>
      </div>
      {(panel === "karaoke" || panel === "match") && (
        <TrackSearch
          key={panel}
          loader={(q) => findTracksAction(performanceId, panel, q)}
          defaultQuery={defaultQuery}
          t={ts}
          onPick={(v) => pick(v.url, panel === "karaoke" && v.hasLyrics)}
        />
      )}
      {panel === "url" && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await changeTrackAction(performanceId, url);
              if (r.ok) {
                setError(null);
                setPanel("none");
                onChanged();
              } else setError(r.error === "invalidUrl" ? t.invalidUrl : t.changeFailed);
            });
          }}
        >
          <p className="text-xs text-muted">{t.changeTrackHint}</p>
          <div className="flex gap-2">
            <Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} className="h-9 text-sm" />
            <Button size="sm" type="submit" disabled={pending}>
              {t.save}
            </Button>
          </div>
        </form>
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

function LyricsPicker({
  performanceId,
  defaultQuery,
  videoDurationMs,
  t,
  onPicked,
}: {
  performanceId: string;
  defaultQuery: string;
  videoDurationMs: number;
  t: Dictionary["karaoke"];
  onPicked: (lines: LyricLine[], title: string, durationMs: number) => void;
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

  // Same-length versions first: their timings match this exact recording
  const sorted = (results ?? [])
    .map((c) => ({ c, m: durationMatch(videoDurationMs, c.durationSec * 1000) }))
    .sort((a, b) => {
      const rank = { same: 0, close: 1, unknown: 2, different: 3 } as const;
      return rank[a.m] - rank[b.m] || Number(b.c.synced) - Number(a.c.synced);
    });

  return (
    <div className="space-y-3 rounded-lg border border-accent/40 bg-surface p-3">
      {videoDurationMs > 0 && <p className="text-xs text-muted">{format(t.pickSameLength, { video: mmss(videoDurationMs) })}</p>}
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
      ) : sorted.length === 0 ? (
        <p className="text-sm text-muted">{t.noResults}</p>
      ) : (
        <ul className="max-h-80 space-y-1 overflow-y-auto">
          {sorted.map(({ c, m }) => (
            <li key={c.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-surface-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{c.title}</p>
                <p className="truncate text-xs text-muted">
                  {c.artist}
                  {c.album ? ` · ${c.album}` : ""}
                </p>
              </div>
              <span className={cn("font-mono text-xs", m === "same" ? "text-success" : m === "different" ? "text-danger" : "text-muted")}>
                {m === "same" ? "✅ " : ""}
                {mmss(c.durationSec * 1000)}
              </span>
              {!c.synced && <Badge>{t.plainOnly}</Badge>}
              <Button
                size="sm"
                variant={m === "same" ? "primary" : "secondary"}
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await importLyricsCandidate(performanceId, c.id);
                    if (r.ok) onPicked(r.lines, r.sourceTitle, r.sourceDurationMs);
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
