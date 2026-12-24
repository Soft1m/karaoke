import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary } from "@/lib/i18n/server";
import { requireUser } from "@/lib/data/session";
import { getKaraokeData } from "@/lib/data/karaoke";
import { Badge, Card } from "@/components/ui";
import { KaraokeStage } from "@/components/karaoke/karaoke-stage";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.karaoke.title };
}

export default async function KaraokePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser(`/karaoke/${id}`)]);
  const data = await getKaraokeData(id, user);
  if (!data) {
    return <Card className="mx-auto max-w-lg text-center text-muted">{t.karaoke.forbidden}</Card>;
  }
  const p = data.performance;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-lg font-bold uppercase tracking-[0.16em] text-accent sm:text-xl">{p.event_name}</p>
          <h1 className="text-balance break-words text-2xl font-bold sm:text-3xl">
            {p.song_title} <span className="font-normal text-muted">— {p.artist}</span>
          </h1>
          <p className="text-sm text-muted">
            {p.owner_display_name}
            {p.participants.length > 0 && ` + ${p.participants.join(", ")}`}
          </p>
        </div>
        {p.queue_status === "performing" && (
          <Badge tone="accent" className="text-sm">
            <span className="size-1.5 animate-pulse rounded-full bg-accent" />
            {t.karaoke.performing}
          </Badge>
        )}
      </header>
      <KaraokeStage
        performanceId={p.id}
        songTitle={p.song_title}
        artist={p.artist}
        originalUrl={p.original_url}
        trackUrl={p.track_url}
        videoHasLyrics={p.video_has_lyrics}
        liveStatus={{ application_status: p.application_status, queue_status: p.queue_status }}
        initialLines={data.lyrics?.lines ?? null}
        initialOffsetMs={data.lyrics?.offsetMs ?? 0}
        initialRate={data.lyrics?.rate ?? 1}
        initialSourceTitle={data.lyrics?.sourceTitle ?? null}
        t={t}
      />
    </div>
  );
}
