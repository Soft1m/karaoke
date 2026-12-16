/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { LyricsEditor } from "@/components/karaoke/lyrics-editor";
import { fakeLines, fakeQueue } from "../_data";

export default async function LyricsPreview() {
  const { t } = await getDictionary();
  const p = fakeQueue[0];
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.lyricsEditor.title}>
        <span className="text-sm text-muted">
          {p.song_title} — {p.artist}
        </span>
      </PageHeader>
      <LyricsEditor performanceId={p.id} videoId={null} initialLines={fakeLines} t={t} />
    </div>
  );
}
