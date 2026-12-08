import { requireAdmin } from "@/lib/data/session";
import { getDictionary } from "@/lib/i18n/server";
import { AdminNav } from "./admin-nav";

// Every /admin route is server-gated here; RLS enforces the same rule in the database.
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const { t } = await getDictionary();
  return (
    <div className="space-y-6">
      <AdminNav
        links={[
          { href: "/admin", label: t.adminNav.dashboard },
          { href: "/admin/event", label: t.adminNav.event },
          { href: "/admin/queue", label: t.adminNav.queue },
          { href: "/admin/voting", label: t.adminNav.voting },
        ]}
      />
      {children}
    </div>
  );
}
