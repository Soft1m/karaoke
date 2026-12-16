import Link from "next/link";
import { getDictionary } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/session";
import { format } from "@/lib/i18n/config";
import { Avatar, Badge, Card, Input, PageHeader } from "@/components/ui";
import type { Tables } from "@/lib/supabase/database.types";

const DAY = 24 * 60 * 60 * 1000;

function UserRow({ p, t, me, dateFmt }: { p: Tables<"profiles">; t: Awaited<ReturnType<typeof getDictionary>>["t"]; me: string; dateFmt: Intl.DateTimeFormat }) {
  const u = t.adminUsers;
  return (
    <Link href={`/admin/users/${p.id}`} className="block">
      <div className="lcd-row flex items-center gap-3 rounded-lg border border-border bg-surface/90 p-3 transition-colors hover:border-accent/50">
        <Avatar url={p.avatar_url} name={p.display_name} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">
            {p.display_name} {p.id === me && <span className="text-sm font-normal text-muted">({u.you})</span>}
          </p>
          <p className="truncate text-sm text-muted">{[p.discord_nickname, p.twitch_nickname].filter(Boolean).join(" · ") || "—"}</p>
          {p.deletion_requested_at && (
            <p className="text-xs text-warning">
              {format(u.deletesOn, { date: dateFmt.format(new Date(new Date(p.deletion_requested_at).getTime() + 7 * DAY)) })}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {p.role === "admin" && <Badge tone="accent">{u.admin}</Badge>}
          {p.status === "disabled" && <Badge tone="danger">{u.disabled}</Badge>}
          {p.deletion_requested_at && <Badge tone="warning">{u.deletionRequested}</Badge>}
        </div>
      </div>
    </Link>
  );
}

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ q?: string; deleted?: string }> }) {
  const [{ q = "", deleted }, { locale, t }, me] = await Promise.all([searchParams, getDictionary(), getCurrentUser()]);
  const u = t.adminUsers;
  const supabase = await createClient();
  const term = q.replace(/[%_,()\\*."']/g, " ").trim().slice(0, 40);

  let query = supabase.from("profiles").select("*").order("created_at", { ascending: false }).limit(300);
  if (term) query = query.or(`display_name.ilike.%${term}%,discord_nickname.ilike.%${term}%`);
  const [{ data: users }, { data: requests }] = await Promise.all([
    query,
    supabase.from("profiles").select("*").not("deletion_requested_at", "is", null).order("deletion_requested_at"),
  ]);
  const dateFmt = new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", { dateStyle: "medium" });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={u.title}>
        <span className="text-sm text-muted">{u.noEmailNote}</span>
      </PageHeader>
      {deleted && <p className="text-sm text-success">{u.deleted}</p>}

      {(requests?.length ?? 0) > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-warning">{u.deletionRequests}</h2>
          {requests!.map((p) => (
            <UserRow key={p.id} p={p} t={t} me={me?.id ?? ""} dateFmt={dateFmt} />
          ))}
        </section>
      )}

      <section className="space-y-3">
        <form className="flex gap-2" role="search">
          <Input name="q" type="search" defaultValue={q} placeholder={u.search} aria-label={u.search} />
        </form>
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">
          {u.all} · {users?.length ?? 0}
        </h2>
        {(users?.length ?? 0) === 0 ? (
          <Card className="text-muted">{u.empty}</Card>
        ) : (
          <div className="lcd-panel lcd-rows">
            {users!.map((p) => (
              <UserRow key={p.id} p={p} t={t} me={me?.id ?? ""} dateFmt={dateFmt} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
