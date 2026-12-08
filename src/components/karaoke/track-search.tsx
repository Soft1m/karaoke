"use client";
import { useEffect, useState, useTransition } from "react";
import { Badge, Button, Input, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { durationMatch, formatTime } from "@/lib/domain/lyrics";
import type { TrackVideo } from "@/lib/youtube/match";

type Loader = (query: string) => Promise<{ ok: true; videos: TrackVideo[]; targetMs?: number | null } | { ok: false; error: string }>;

/** YouTube search results with thumbnails, length and (optionally) a length match against the lyrics. */
export function TrackSearch({
  loader,
  defaultQuery,
  t,
  onPick,
  autoSearch = true,
}: {
  loader: Loader;
  defaultQuery: string;
  t: Dictionary["trackSearch"];
  onPick: (video: TrackVideo) => void;
  autoSearch?: boolean;
}) {
  const [query, setQuery] = useState(defaultQuery);
  const [videos, setVideos] = useState<TrackVideo[] | null>(null);
  const [targetMs, setTargetMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const search = (q = query) =>
    start(async () => {
      const r = await loader(q);
      if (r.ok) {
        setVideos(r.videos);
        setTargetMs(r.targetMs ?? null);
        setError(null);
      } else {
        setVideos([]);
        setError(r.error === "notConfigured" ? t.notConfigured : t.failed);
      }
    });

  useEffect(() => {
    if (autoSearch && defaultQuery.trim()) search(defaultQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once
  }, []);

  return (
    <div className="space-y-3 rounded-lg border border-accent/40 bg-surface p-3">
      {targetMs && <p className="text-xs text-muted">{t.matchHint.replace("{len}", formatTime(targetMs).slice(0, 5))}</p>}
      <div className="flex gap-2">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              search();
            }
          }}
          placeholder={t.placeholder}
          className="h-9 text-sm"
        />
        <Button type="button" size="sm" onClick={() => search()} disabled={pending || !query.trim()}>
          {t.search}
        </Button>
      </div>
      {pending ? (
        <p className="animate-pulse text-sm text-muted">{t.searching}</p>
      ) : error ? (
        <p className="text-sm text-warning">{error}</p>
      ) : videos && videos.length === 0 ? (
        <p className="text-sm text-muted">{t.nothing}</p>
      ) : (
        videos && (
          <ul className="max-h-96 space-y-1.5 overflow-y-auto">
            {videos.map((v) => {
              const m = durationMatch(v.durationMs, targetMs);
              return (
                <li key={v.videoId} className="flex items-center gap-3 rounded-md p-1.5 hover:bg-surface-2">
                  {v.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnail
                    <img src={v.thumbnail} alt="" width={96} height={54} className="h-[54px] w-24 shrink-0 rounded object-cover" />
                  ) : (
                    <span className="h-[54px] w-24 shrink-0 rounded bg-border" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-medium">{v.title}</p>
                    <p className="truncate text-xs text-muted">{v.channel}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span className={cn("font-mono text-xs", m === "same" ? "text-success" : m === "different" ? "text-danger" : "text-muted")}>
                        {m === "same" ? "✅ " : ""}
                        {formatTime(v.durationMs).slice(0, 5)}
                      </span>
                      {v.hasLyrics && <Badge tone="accent">{t.withLyrics}</Badge>}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    <Button type="button" size="sm" variant={m === "same" || v.hasLyrics ? "primary" : "secondary"} onClick={() => onPick(v)}>
                      {t.use}
                    </Button>
                    <a href={v.url} target="_blank" rel="noopener noreferrer" className="text-center text-xs text-muted hover:text-text">
                      ↗
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        )
      )}
    </div>
  );
}
