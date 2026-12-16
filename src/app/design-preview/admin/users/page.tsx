/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import Link from "next/link";
import { getDictionary } from "@/lib/i18n/server";
import { Avatar, Badge, Input, PageHeader } from "@/components/ui";
import { fakeUsers } from "../../_data";

export default async function UsersPreview() {
  const { t } = await getDictionary();
  const u = t.adminUsers;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={u.title}>
        <span className="text-sm text-muted">{u.noEmailNote}</span>
      </PageHeader>
      <section className="space-y-3">
        <Input name="q" type="search" placeholder={u.search} aria-label={u.search} />
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">
          {u.all} · {fakeUsers.length}
        </h2>
        <div className="lcd-panel lcd-rows">
          {fakeUsers.map((p) => (
            <Link key={p.id} href="/design-preview/admin/user" className="block">
              <div className="lcd-row flex items-center gap-3 rounded-lg border border-border bg-surface/90 p-3">
                <Avatar url={p.avatar_url} name={p.display_name} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{p.display_name}</p>
                  <p className="truncate text-sm text-muted">{p.discord_nickname || "—"}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {p.role === "admin" && <Badge tone="accent">{u.admin}</Badge>}
                  {p.status === "disabled" && <Badge tone="danger">{u.disabled}</Badge>}
                  {p.deletion_requested_at && <Badge tone="warning">{u.deletionRequested}</Badge>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
