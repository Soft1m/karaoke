import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/server";
import { getActiveEvent } from "@/lib/data/events";
import { requireAdmin } from "@/lib/data/session";
import { getPublicLeaderboard } from "@/lib/data/votes";
import { Avatar, Badge, Card, PageHeader, Icon } from "@/components/ui";
import { LeaderboardList } from "@/components/features/leaderboard-list";
import { RealtimeRefresh } from "@/components/features/realtime-refresh";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.leaderboard.title };
}

export default async function LeaderboardPage() {
  const [{ t }, event] = await Promise.all([getDictionary(), getActiveEvent(), requireAdmin()]);
  if (!event) {
    return (
      <div>
        <PageHeader title={t.leaderboard.title} />
        <Card className="text-muted">{t.leaderboard.noEvent}</Card>
      </div>
    );
  }
  const rows = await getPublicLeaderboard(event.id);
  const final = !!event.results_finalized_at;
  const winners = final ? rows.filter((r) => r.position === 1) : [];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <RealtimeRefresh eventId={event.id} />
      <PageHeader title={t.leaderboard.title}>
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted">{event.name}</span>
          <Badge tone={final ? "success" : "accent"}>
            {!final && <span className="size-1.5 animate-pulse rounded-full bg-accent" />}
            {final ? t.leaderboard.final : t.leaderboard.live}
          </Badge>
        </div>
      </PageHeader>

      {winners.length > 0 && (
        <Card glow className="relative overflow-hidden text-center">
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[image:var(--gradient-brand)] opacity-10" />
          <p className="relative text-sm font-semibold uppercase tracking-[0.25em] text-accent">
            <Icon name="trophy" className="mr-1 inline" />
            {winners.length > 1 ? t.leaderboard.winners : t.leaderboard.winner}
          </p>
          <div className="relative mt-4 flex flex-wrap justify-center gap-8">
            {winners.map((w) => (
              <div key={w.performance_id} className="flex flex-col items-center gap-2">
                <Avatar url={w.avatar_url} name={w.owner_display_name} size={80} />
                <p className="text-2xl font-bold">{w.owner_display_name}</p>
                <p className="text-muted">
                  {w.song_title} — {w.artist}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {rows.length === 0 ? (
        <Card className="text-muted">{t.leaderboard.empty}</Card>
      ) : (
        <LeaderboardList rows={rows} t={t} final={final} />
      )}
    </div>
  );
}
