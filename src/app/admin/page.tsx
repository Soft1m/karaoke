import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminDashboardPage() {
  const { t } = await getDictionary();
  const supabase = await createClient();
  const [{ count: users }, { count: events }] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    supabase.from("events").select("id", { count: "exact", head: true }),
  ]);

  return (
    <div>
      <PageHeader title={t.admin.title} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="text-sm text-muted">Users</p>
          <p className="mt-1 text-3xl font-bold">{users ?? 0}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted">Events</p>
          <p className="mt-1 text-3xl font-bold">{events ?? 0}</p>
        </Card>
      </div>
      <p className="mt-6 text-sm text-muted">{t.admin.intro}</p>
    </div>
  );
}
