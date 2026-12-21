/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { AdminNav } from "@/app/admin/admin-nav";

export default async function AdminPreviewLayout({ children }: { children: React.ReactNode }) {
  const { t } = await getDictionary();
  const n = t.adminNav;
  const b = "/design-preview/admin";
  return (
    <div className="space-y-6">
      <AdminNav
        links={[
          { href: `${b}/dashboard`, label: n.dashboard },
          { href: `${b}/event`, label: n.event },
          { href: `${b}/queue`, label: n.queue },
          { href: "/design-preview/stage", label: n.stage },
          { href: `${b}/applications`, label: n.applications, badge: { n: 2, label: n.pendingBadge.replace("{n}", "2") } },
          { href: `${b}/voting`, label: n.voting },
          { href: `${b}/media`, label: n.media },
          { href: `${b}/users`, label: n.users },
          { href: `${b}/logs`, label: n.logs },
        ]}
      />
      {children}
    </div>
  );
}
