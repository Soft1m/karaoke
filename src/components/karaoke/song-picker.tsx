"use client";
import { useRef, useState, useTransition } from "react";
import { Badge, Button, Icon, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { formatTime } from "@/lib/domain/lyrics";
import type { TrackVideo } from "@/lib/youtube/match";
import type { SongVersions } from "@/lib/karaoke/versions";
import { findSongVersionsAction } from "@/app/song-actions";

export type SongSelection = {
  original: TrackVideo | null;
  lrclibId: number | null;
  minus: TrackVideo | null;
};

const mmss = (ms: number) => formatTime(ms).slice(0, 5);

/**
 * One step to set up a song: finds synced lyrics + the official recording they were
 * timed for (→ "with voice", always in sync) and karaoke videos (→ "minus").
 */
export function SongPicker({
  getQuery,
  t,
  onSelect,
  applyLabel,
  busy,
}: {
  /** Returns the current artist/title (read lazily from the form). */
  getQuery: () => { artist: string; title: string };
  t: Dictionary["songPicker"];
  onSelect: (s: SongSelection) => void;
  /** When set, shows an explicit apply button instead of reporting every change. */
  applyLabel?: string;
  busy?: boolean;
}) {
  const [versions, setVersions] = useState<SongVersions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [original, setOriginal] = useState<TrackVideo | null>(null);
  const [minus, setMinus] = useState<TrackVideo | null>(null);
  const [pending, start] = useTransition();

  const emit = (o: TrackVideo | null, m: TrackVideo | null, v = versions) => {
    if (!applyLabel) onSelect({ original: o, lrclibId: o ? (v?.lyrics?.id ?? null) : null, minus: m });
  };

  const find = () => {
    const { artist, title } = getQuery();
    if (!artist.trim() && !title.trim()) {
      setError(t.needArtistTitle);
      return;
    }
    start(async () => {
      const r = await findSongVersionsAction(artist, title).catch(() => null);
      if (!r || !r.ok) {
        setError(!r ? t.failed : r.error === "auth" ? t.needLogin : t.needArtistTitle);
        return;
      }
      setError(null);
      setVersions(r.versions);
      const o = r.versions.originals[0] ?? null;
      const m = r.versions.karaoke[0] ?? null;
      setOriginal(o);
      setMinus(m);
      emit(o, m, r.versions);
    });
  };

  return (
    <div className="song-picker space-y-3">
      <Button type="button" variant={versions ? "secondary" : "primary"} onClick={find} disabled={pending}>
        <Icon name="search" />
        {pending ? t.searching : versions ? t.refind : t.find}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-warning">
          {error}
        </p>
      )}

      {versions && !pending && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* With the singer's voice */}
          <section className="picker-list space-y-2 rounded-lg border border-accent/40 bg-surface p-3">
            <h2 className="font-semibold">{t.singerTitle}</h2>
            {!versions.lyrics ? (
              <p className="text-sm text-muted">{t.noLyrics}</p>
            ) : !versions.youtube ? (
              <p className="text-sm text-warning">{t.notConfigured}</p>
            ) : versions.originals.length === 0 ? (
              <p className="text-sm text-warning">{versions.youtubeFailed ? t.unavailable : t.singerNoMatch}</p>
            ) : (
              <>
                <p className="text-sm text-muted">{t.singerHint.replace("{len}", mmss(versions.lyrics.durationSec * 1000))}</p>
                <VideoChoices
                  label={t.singerTitle}
                  videos={versions.originals}
                  selected={original}
                  noneLabel={t.none}
                  previewLabel={t.preview}
                  badge={() => (
                    <Badge tone="success">
                      <Icon name="check" size={12} />
                    </Badge>
                  )}
                  onChange={(v) => {
                    setOriginal(v);
                    emit(v, minus);
                  }}
                />
              </>
            )}
          </section>

          {/* Minus */}
          <section className="picker-list space-y-2 rounded-lg border border-border bg-surface p-3">
            <h2 className="font-semibold">{t.minusTitle}</h2>
            {!versions.youtube ? (
              <p className="text-sm text-warning">{t.notConfigured}</p>
            ) : versions.karaoke.length === 0 ? (
              <p className={cn("text-sm", versions.youtubeFailed ? "text-warning" : "text-muted")}>{versions.youtubeFailed ? t.unavailable : t.noKaraoke}</p>
            ) : (
              <>
                <p className="text-sm text-muted">{t.minusHint}</p>
                <VideoChoices
                  label={t.minusTitle}
                  videos={versions.karaoke}
                  selected={minus}
                  noneLabel={t.none}
                  previewLabel={t.preview}
                  onChange={(v) => {
                    setMinus(v);
                    emit(original, v);
                  }}
                />
              </>
            )}
          </section>
        </div>
      )}

      {versions && applyLabel && (
        <Button
          type="button"
          disabled={busy || (!original && !minus)}
          onClick={() => onSelect({ original, lrclibId: original ? (versions.lyrics?.id ?? null) : null, minus })}
        >
          {applyLabel}
        </Button>
      )}
    </div>
  );
}

export function VideoChoices({
  label,
  videos,
  selected,
  noneLabel,
  previewLabel,
  badge,
  onChange,
}: {
  label?: string;
  videos: TrackVideo[];
  selected: TrackVideo | null;
  noneLabel: string;
  previewLabel: string;
  badge?: (v: TrackVideo) => React.ReactNode;
  onChange: (v: TrackVideo | null) => void;
}) {
  const options: (TrackVideo | null)[] = [...videos, null];
  // Scoped to this group: the page can hold two pickers ("with voice" and "minus"), each with a "none" option.
  const groupRef = useRef<HTMLDivElement>(null);
  const move = (from: number, step: number) => {
    const next = options[(from + step + options.length) % options.length];
    onChange(next);
    requestAnimationFrame(() => {
      const el = groupRef.current?.querySelector<HTMLElement>(`[data-choice="${next?.videoId ?? "none"}"]`);
      el?.focus();
    });
  };
  const keys = (idx: number, v: TrackVideo | null) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onChange(v);
    } else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      move(idx, 1);
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      move(idx, -1);
    }
  };
  return (
    <div ref={groupRef} className="max-h-80 space-y-1 overflow-y-auto" role="radiogroup" aria-label={label}>
      {videos.map((v, idx) => {
        const active = selected?.videoId === v.videoId;
        return (
          <div
            key={v.videoId}
            className={cn(
              "choice flex items-center gap-1 rounded-md border transition-colors",
              active ? "border-accent bg-accent/10" : "border-transparent hover:bg-surface-2",
            )}
          >
            <div
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              data-choice={v.videoId}
              onClick={() => onChange(v)}
              onKeyDown={keys(idx, v)}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md p-1.5"
            >
              {v.thumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnail
                <img src={v.thumbnail} alt="" width={80} height={45} className="h-[45px] w-20 shrink-0 rounded object-cover" />
              ) : (
                <span className="h-[45px] w-20 shrink-0 rounded bg-border" />
              )}
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm">{v.title}</p>
                <p className="flex items-center gap-1.5 text-sm text-muted">
                  <span className="truncate">{v.channel}</span>· <span className="font-mono">{mmss(v.durationMs)}</span>
                  {badge?.(v)}
                </p>
              </div>
            </div>
            <a
              href={v.url}
              target="_blank"
              rel="noopener noreferrer"
              className="choice-preview inline-flex size-9 shrink-0 items-center justify-center rounded text-xs text-muted hover:text-text max-sm:size-11"
              aria-label={`${previewLabel}: ${v.title}`}
            >
              <Icon name="external" size={14} />
            </a>
          </div>
        );
      })}
      <div
        role="radio"
        aria-checked={!selected}
        tabIndex={!selected ? 0 : -1}
        data-choice="none"
        onClick={() => onChange(null)}
        onKeyDown={keys(videos.length, null)}
        className={cn("w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-sm max-sm:flex max-sm:min-h-11 max-sm:items-center", !selected ? "text-accent" : "text-muted hover:text-text")}
      >
        {!selected ? "● " : "○ "}
        {noneLabel}
      </div>
    </div>
  );
}
