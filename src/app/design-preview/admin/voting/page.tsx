/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { VotingBoard } from "@/app/admin/voting/voting-board";
import type { AdminScoreRow } from "@/lib/data/admin-voting";
import { fakeEvent, fakeQueue } from "../../_data";

/** Shows a shared first place (two winners). ?final=1 shows the finalized state. */
export default async function VotingPreview({ searchParams }: { searchParams: Promise<{ final?: string }> }) {
  const [{ final }, { t }] = await Promise.all([searchParams, getDictionary()]);
  const rows: AdminScoreRow[] = fakeQueue.slice(0, 6).map((q, i) => ({
    performance_id: q.id,
    position: [1, 1, 3, 4, 5, null][i],
    performer: q.owner_display_name,
    participants: [],
    song_title: q.song_title,
    artist: q.artist,
    vote_count: 12 - i,
    total_points: [104, 104, 88, 71, 60, 0][i],
    votes: [
      { id: `v${i}a`, rating: 9, voter: "DJ Kavun", updated_at: "" },
      { id: `v${i}b`, rating: 8, voter: "Яна Ямка", updated_at: "" },
    ],
  }));
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t.adminVoting.title}>
        <span className="text-sm text-muted">{fakeEvent.name}</span>
      </PageHeader>
      <VotingBoard eventId={fakeEvent.id} votingOpen={!final} finalized={!!final} rows={rows} t={t} />
    </div>
  );
}
