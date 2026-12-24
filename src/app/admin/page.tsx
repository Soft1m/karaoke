import type { Metadata } from "next";
import Link from "next/link";
import { getDictionary } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminCurrentEvent } from "@/lib/data/admin";
import { Badge, ButtonLink, Card, PageHeader } from "@/components/ui";
import { RealtimeRefresh } from "@/components/features/realtime-refresh";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.admin.title };
}

function Stat({ label, value, highlight, action }: { label: string; value: number | string; highlight?: boolean; action?: { href: string; label: string } }) {
  return (
    <Card className={highlight ? "stat is-alert relative border-2 border-warning p-4 sm:p-5" : "stat p-4 sm:p-5"}>
      <p className={highlight ? "text-sm font-semibold text-warning" : "text-sm text-muted"}>{label}</p>
      <p className={highlight ? "stat-value mt-1 text-3xl font-bold text-warning" : "stat-value mt-1 text-3xl font-bold"}>{value}</p>
      {action && (
        // The whole card is the link target (stretched), so it is easy to hit on a phone.
        <Link
          href={action.href}
          className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-accent after:absolute after:inset-0 after:rounded-lg after:content-[''] hover:underline focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent"
        >
          {action.label} →
        </Link>
      )}
    </Card>
  );
}

export default async function AdminDashboardPage() {
  const [{ t }, event] = await Promise.all([getDictionary(), getAdminCurrentEvent()]);
  const supabase = await createClient();
  const [{ count: users }, perfsRes, votesRes] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    event
      ? supabase.from("performances").select("owner_display_name, song_title, application_status, queue_status").eq("event_id", event.id)
      : Promise.resolve({ data: [] as { owner_display_name: string; song_title: string; application_status: string; queue_status: string }[] }),
    event
      ? supabase.from("votes").select("id, performances!inner(event_id)", { count: "exact", head: true }).eq("performances.event_id", event.id)
      : Promise.resolve({ count: 0 }),
  ]);
  const rows = perfsRes.data ?? [];
  const active = rows.filter((r) => r.application_status !== "cancelled");
  const approved = active.filter((r) => r.application_status === "approved");
  const pending = active.filter((r) => r.application_status === "pending").length;
  const performing = approved.find((r) => r.queue_status === "performing");
  const next = approved.find((r) => r.queue_status === "next");
  const waiting = approved.filter((r) => r.queue_status === "waiting").length;

  return (
    <div className="space-y-6">
      {event && <RealtimeRefresh eventId={event.id} />}
      <PageHeader title={t.admin.title}>
        {event && (
          <span className="flex items-center gap-2 text-sm text-muted">
            {event.name} <Badge>{t.home.status[event.status]}</Badge>
          </span>
        )}
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t.admin.statUsers} value={users ?? 0} />
        <Stat label={t.admin.statApplications} value={active.length} />
        <Stat
          label={t.applicationStatus.pending}
          value={pending}
          highlight={pending > 0}
          action={pending > 0 ? { href: "/admin/applications?status=pending", label: t.admin.review } : undefined}
        />
        <Stat label={t.admin.statApproved} value={approved.length} />
        <Stat label={t.queueStatus.completed} value={approved.filter((r) => r.queue_status === "completed").length} />
        <Stat label={t.queue.waiting} value={waiting} />
        <Stat label={t.admin.statVotes} value={votesRes.count ?? 0} />
        <Card className="stat p-4 sm:p-5">
          <p className="text-sm text-muted">{t.adminVoting.title}</p>
          <p className="mt-2">
            <Badge tone={event?.results_finalized_at ? "success" : event?.voting_open ? "accent" : "neutral"}>
              {event?.results_finalized_at ? t.adminVoting.statusFinal : event?.voting_open ? t.adminVoting.statusOpen : t.adminVoting.statusClosed}
            </Badge>
          </p>
        </Card>
      </div>

      <Card className="now-strip grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-center">
        <div>
          <p className="text-sm text-muted">{t.queue.nowPerforming}</p>
          <p className="font-semibold">{performing ? `${performing.owner_display_name} — ${performing.song_title}` : t.queue.nobodyOnStage}</p>
        </div>
        <div>
          <p className="text-sm text-muted">{t.queue.upNext}</p>
          <p className="font-semibold">{next ? `${next.owner_display_name} — ${next.song_title}` : "—"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/admin/queue">{t.adminNav.queue}</ButtonLink>
          {pending > 0 && (
            <ButtonLink href="/admin/applications?status=pending" variant="secondary">
              {t.applicationStatus.pending}
            </ButtonLink>
          )}
        </div>
      </Card>
    </div>
  );
}
