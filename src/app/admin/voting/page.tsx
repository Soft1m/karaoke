import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/server";
import { getAdminCurrentEvent } from "@/lib/data/admin";
import { getAdminScores } from "@/lib/data/admin-voting";
import { ButtonLink, Card, PageHeader } from "@/components/ui";
import { RealtimeRefresh } from "@/components/features/realtime-refresh";
import { ScoreWatcher } from "./score-watcher";
import { VotingBoard } from "./voting-board";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.adminVoting.title };
}

export default async function AdminVotingPage() {
  const [{ t }, event] = await Promise.all([getDictionary(), getAdminCurrentEvent()]);
  if (!event) {
    return (
      <Card className="space-y-3">
        <p className="text-muted">{t.adminQueue.noEvent}</p>
        <ButtonLink href="/admin/event?new=1">{t.adminEvent.create}</ButtonLink>
      </Card>
    );
  }
  const rows = await getAdminScores(event.id);
  return (
    <div className="mx-auto max-w-4xl">
      <RealtimeRefresh eventId={event.id} />
      <ScoreWatcher eventId={event.id} />
      <PageHeader title={t.adminVoting.title}>
        <span className="text-sm text-muted">{event.name}</span>
      </PageHeader>
      <VotingBoard eventId={event.id} votingOpen={event.voting_open} finalized={!!event.results_finalized_at} rows={rows} t={t} />
    </div>
  );
}
