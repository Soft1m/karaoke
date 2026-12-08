import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminCurrentEvent } from "@/lib/data/admin";
import { ButtonLink, Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Admin" };

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-3xl font-bold">{value}</p>
    </Card>
  );
}

export default async function AdminDashboardPage() {
  const [{ t }, event] = await Promise.all([getDictionary(), getAdminCurrentEvent()]);
  const supabase = await createClient();
  const [{ count: users }, perfs] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    event
      ? supabase.from("performances").select("application_status, queue_status").eq("event_id", event.id)
      : Promise.resolve({ data: [] as { application_status: string; queue_status: string }[] }),
  ]);
  const rows = perfs.data ?? [];
  const active = rows.filter((r) => r.application_status !== "cancelled");
  const approved = active.filter((r) => r.application_status === "approved");
  const performing = approved.find((r) => r.queue_status === "performing");

  return (
    <div className="space-y-6">
      <PageHeader title={t.admin.title}>
        {event && <span className="text-sm text-muted">{event.name} · {t.home.status[event.status]}</span>}
      </PageHeader>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Registered users" value={users ?? 0} />
        <Stat label="Applications" value={active.length} />
        <Stat label={t.applicationStatus.pending} value={active.filter((r) => r.application_status === "pending").length} />
        <Stat label={t.queueStatus.completed} value={approved.filter((r) => r.queue_status === "completed").length} />
      </div>
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p>
          <span className="text-muted">{t.queue.nowPerforming}: </span>
          {performing ? t.queueStatus.performing : t.queue.nobodyOnStage}
        </p>
        <div className="flex gap-2">
          <ButtonLink href="/admin/queue">{t.adminNav.queue} →</ButtonLink>
          <ButtonLink href="/admin/event" variant="secondary">
            {t.adminNav.event}
          </ButtonLink>
        </div>
      </Card>
    </div>
  );
}
