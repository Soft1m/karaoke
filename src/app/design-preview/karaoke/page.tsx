/** DESIGN PREVIEW SCAFFOLDING — mirrors src/app/karaoke/[id]/page.tsx with fake data. Remove before shipping.
 *  Do not click controls here: timing/lyrics actions would call real server actions (they fail on the fake id). */
import { getDictionary } from "@/lib/i18n/server";
import { Badge } from "@/components/ui";
import { KaraokeStage } from "@/components/karaoke/karaoke-stage";
import { fakeEvent, fakeLines, fakeQueue } from "../_data";
import { RecorderPreview } from "../recorder/view";

export default async function KaraokePreview() {
  const { t } = await getDictionary();
  const p = fakeQueue[0];
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-accent">{fakeEvent.name}</p>
          <h1 className="text-balance break-words text-2xl font-bold sm:text-3xl">
            {p.song_title} <span className="font-normal text-muted">— {p.artist}</span>
          </h1>
          <p className="text-sm text-muted">{p.owner_display_name}</p>
        </div>
        <Badge tone="accent" className="text-sm">
          <span className="size-1.5 animate-pulse rounded-full bg-accent" />
          {t.karaoke.performing}
        </Badge>
      </header>
      <KaraokeStage
        performanceId={p.id}
        songTitle={p.song_title}
        artist={p.artist}
        originalUrl="https://www.youtube.com/watch?v=AAAAAAAAAAA"
        trackUrl="https://www.youtube.com/watch?v=BBBBBBBBBBB"
        videoHasLyrics={false}
        liveStatus={{ application_status: "approved", queue_status: p.queue_status }}
        initialLines={fakeLines}
        initialOffsetMs={0}
        initialRate={1}
        initialSourceTitle={null}
        t={t}
      />
      {/* static copy of the Go-live panel while live, for review */}
      <RecorderPreview t={t.live} />
    </div>
  );
}
