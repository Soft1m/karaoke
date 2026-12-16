/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { Badge, ButtonLink, Card, PageHeader } from "@/components/ui";
import { fakeEvent, fakeQueue } from "../../_data";

function Stat({ label, value, highlight }: { label: string; value: number | string; highlight?: boolean }) {
  return (
    <Card className={highlight ? "stat is-alert border-warning/50 p-4 sm:p-5" : "stat p-4 sm:p-5"}>
      <p className="text-sm text-muted">{label}</p>
      <p className={highlight ? "stat-value mt-1 text-3xl font-bold text-warning" : "stat-value mt-1 text-3xl font-bold"}>{value}</p>
    </Card>
  );
}

export default async function DashboardPreview() {
  const { t } = await getDictionary();
  const p = fakeQueue[0];
  const n = fakeQueue[1];
  return (
    <div className="space-y-6">
      <PageHeader title={t.admin.title}>
        <span className="flex items-center gap-2 text-sm text-muted">
          {fakeEvent.name} <Badge>{t.home.status.live}</Badge>
        </span>
      </PageHeader>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t.admin.statUsers} value={42} />
        <Stat label={t.admin.statApplications} value={11} />
        <Stat label={t.applicationStatus.pending} value={1} highlight />
        <Stat label={t.admin.statApproved} value={10} />
        <Stat label={t.queueStatus.completed} value={2} />
        <Stat label={t.queue.waiting} value={5} />
        <Stat label={t.admin.statVotes} value={57} />
        <Card className="stat p-4 sm:p-5">
          <p className="text-sm text-muted">{t.adminVoting.title}</p>
          <p className="mt-2">
            <Badge tone="accent">{t.adminVoting.statusOpen}</Badge>
          </p>
        </Card>
      </div>
      <Card className="now-strip grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-center">
        <div>
          <p className="text-sm text-muted">{t.queue.nowPerforming}</p>
          <p className="font-semibold">{`${p.owner_display_name} — ${p.song_title}`}</p>
        </div>
        <div>
          <p className="text-sm text-muted">{t.queue.upNext}</p>
          <p className="font-semibold">{`${n.owner_display_name} — ${n.song_title}`}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/design-preview/admin/queue">{t.adminNav.queue}</ButtonLink>
          <ButtonLink href="/design-preview/admin/applications" variant="secondary">
            {t.applicationStatus.pending}
          </ButtonLink>
        </div>
      </Card>
    </div>
  );
}
