import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary } from "@/lib/i18n/server";
import { requireUser } from "@/lib/data/session";
import { getKaraokeData } from "@/lib/data/karaoke";
import { toTrackTime } from "@/lib/domain/lyrics";
import { getYouTubeVideoId } from "@/lib/domain/media";
import { Card, PageHeader } from "@/components/ui";
import { LyricsEditor } from "@/components/karaoke/lyrics-editor";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.lyricsEditor.title };
}

export default async function LyricsEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser(`/karaoke/${id}/lyrics`)]);
  const data = await getKaraokeData(id, user);
  if (!data) return <Card className="mx-auto max-w-lg text-center text-muted">{t.karaoke.forbidden}</Card>;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.lyricsEditor.title}>
        <span className="text-sm text-muted">
          {data.performance.song_title} — {data.performance.artist}
        </span>
      </PageHeader>
      <LyricsEditor
        performanceId={id}
        videoId={getYouTubeVideoId(data.performance.original_url ?? data.performance.track_url)}
        // Saving here resets the offset and tempo tuned on the karaoke screen, so bake them into the times first.
        initialLines={data.lyrics ? toTrackTime(data.lyrics.lines, data.lyrics.offsetMs, data.lyrics.rate) : null}
        t={t}
      />
    </div>
  );
}
