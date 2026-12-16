/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { VotingBoard } from "@/app/admin/voting/voting-board";
import type { AdminScoreRow } from "@/lib/data/admin-voting";
import { fakeEvent, fakeQueue } from "../../_data";

export default async function VotingPreview() {
  const { t } = await getDictionary();
  const rows: AdminScoreRow[] = fakeQueue.slice(0, 6).map((q, i) => ({
    performance_id: q.id,
    position: i < 5 ? i + 1 : null,
    performer: q.owner_display_name,
    participants: [],
    song_title: q.song_title,
    artist: q.artist,
    vote_count: 12 - i,
    total_points: [104, 96, 88, 71, 60, 0][i],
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
      <VotingBoard eventId={fakeEvent.id} votingOpen finalized={false} rows={rows} t={t} />
    </div>
  );
}
