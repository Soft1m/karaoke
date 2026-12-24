import type { Metadata } from "next";
import { cookies } from "next/headers";
import { requireAdmin } from "@/lib/data/session";
import { getDictionary } from "@/lib/i18n/server";
import { format } from "@/lib/i18n/config";
import { createClient } from "@/lib/supabase/server";
import { getAdminCurrentEvent } from "@/lib/data/admin";
import { getSiteTitle } from "@/lib/data/events";
import { ADMIN_THEME_COOKIE, adminThemeLabels, parseAdminTheme } from "@/lib/admin-theme";
import { AdminNav } from "./admin-nav";

// Every /admin route is server-gated here; RLS enforces the same rule in the database.
export const dynamic = "force-dynamic";
// A plain string title here would drop the root template for admin sub-pages, so re-declare it.
export async function generateMetadata(): Promise<Metadata> {
  const [{ t }, siteTitle] = await Promise.all([getDictionary(), getSiteTitle()]);
  return { title: { default: t.admin.title, template: `%s · ${siteTitle}` } };
}

/** Pending applications of the event admins work on: one head-only count query, no rows transferred. */
async function countPending(): Promise<number> {
  const event = await getAdminCurrentEvent();
  if (!event) return 0;
  const supabase = await createClient();
  const { count } = await supabase
    .from("performances")
    .select("id", { count: "exact", head: true })
    .eq("event_id", event.id)
    .eq("application_status", "pending");
  return count ?? 0;
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const [{ t }, pending, jar] = await Promise.all([getDictionary(), countPending(), cookies()]);
  const theme = parseAdminTheme(jar.get(ADMIN_THEME_COOKIE)?.value);
  return (
    <div className="space-y-6">
      <AdminNav
        label={t.admin.title}
        theme={theme}
        themeLabels={adminThemeLabels(t.adminNav)}
        links={[
          { href: "/admin", label: t.adminNav.dashboard },
          { href: "/admin/event", label: t.adminNav.event },
          { href: "/admin/queue", label: t.adminNav.queue },
          { href: "/admin/stage", label: t.adminNav.stage },
          {
            href: "/admin/applications",
            label: t.adminNav.applications,
            badge: pending > 0 ? { n: pending, label: format(t.adminNav.pendingBadge, { n: pending }) } : undefined,
          },
          { href: "/admin/voting", label: t.adminNav.voting },
          { href: "/admin/media", label: t.adminNav.media },
          { href: "/admin/users", label: t.adminNav.users },
          { href: "/admin/logs", label: t.adminNav.logs },
        ]}
      />
      {children}
    </div>
  );
}
