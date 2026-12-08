import { getDictionary } from "@/lib/i18n/server";
import { Card, PageHeader } from "@/components/ui";

// Phase 3: positions-only public leaderboard.
export default async function LeaderboardPage() {
  const { t } = await getDictionary();
  return (
    <div>
      <PageHeader title={t.nav.leaderboard} />
      <Card className="text-muted">{t.placeholders.leaderboard}</Card>
    </div>
  );
}
