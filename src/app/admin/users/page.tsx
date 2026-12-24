import type { Metadata } from "next";
import Link from "next/link";
import { getDictionary } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/session";
import { SITE_TIME_ZONE, format, intlLocale } from "@/lib/i18n/config";
import { Avatar, Badge, PageHeader, cn } from "@/components/ui";
import type { Tables } from "@/lib/supabase/database.types";
import { DataTable, EmptyState, FilterChip, SearchBox, SortHeader, compareBy, readSort, rowClass, stretchedLink, theadClass, type SortDir } from "../data-table";

const DAY = 24 * 60 * 60 * 1000;
const SORTS = ["name", "role", "joined"] as const;
const ROLE_FILTERS = ["all", "admin", "disabled"] as const;
type Dict = Awaited<ReturnType<typeof getDictionary>>["t"];

function UsersTable({
  users,
  t,
  me,
  dateFmt,
  sort,
}: {
  users: Tables<"profiles">[];
  t: Dict;
  me: string;
  dateFmt: Intl.DateTimeFormat;
  /** Omit for a plain (unsortable) table. */
  sort?: { col: string; dir: SortDir; href: (col: string, dir: SortDir) => string };
}) {
  const u = t.adminUsers;
  const head = (label: string, col: string, className?: string, defaultDir?: SortDir) =>
    sort ? (
      <SortHeader label={label} col={col} current={sort.col} dir={sort.dir} href={sort.href} className={className} defaultDir={defaultDir} />
    ) : (
      <th scope="col" className={cn("px-3 py-2.5 font-semibold", className)}>
        {label}
      </th>
    );
  return (
    <DataTable>
      <thead className={theadClass}>
        <tr>
          {head(t.profile.displayName, "name")}
          <th scope="col" className="hidden px-3 py-2.5 font-semibold md:table-cell">
            Discord · Twitch
          </th>
          {head(u.role, "role")}
          {head(u.joined, "joined", "hidden text-right sm:table-cell", "desc")}
        </tr>
      </thead>
      <tbody>
        {users.map((p) => (
          <tr key={p.id} className={cn(rowClass, p.status === "disabled" && "text-muted")}>
            <td className="max-w-0 px-3 py-2">
              <div className="flex items-center gap-3">
                <Avatar url={p.avatar_url} name={p.display_name} size={32} />
                <div className="min-w-0">
                  <Link href={`/admin/users/${p.id}`} className={cn("block min-w-11 truncate font-semibold", stretchedLink)}>
                    {p.display_name}
                    {p.id === me && <span className="ml-1 text-xs font-normal text-muted">({u.you})</span>}
                  </Link>
                  <span className="block truncate text-xs text-muted md:hidden">
                    {[p.discord_nickname, p.twitch_nickname].filter(Boolean).join(" · ") || "—"}
                  </span>
                  {p.deletion_requested_at && (
                    <span className="block text-xs text-warning">
                      {format(u.deletesOn, { date: dateFmt.format(new Date(new Date(p.deletion_requested_at).getTime() + 7 * DAY)) })}
                    </span>
                  )}
                </div>
              </div>
            </td>
            <td className="hidden max-w-0 px-3 py-2 text-muted md:table-cell">
              <span className="block truncate">{[p.discord_nickname, p.twitch_nickname].filter(Boolean).join(" · ") || "—"}</span>
            </td>
            <td className="px-3 py-2">
              <div className="flex flex-wrap gap-1">
                <Badge tone={p.role === "admin" ? "accent" : "neutral"}>{p.role === "admin" ? u.admin : u.user}</Badge>
                {p.status === "disabled" && <Badge tone="danger">{u.disabled}</Badge>}
                {p.deletion_requested_at && <Badge tone="warning">{u.deletionRequested}</Badge>}
              </div>
            </td>
            <td className="hidden whitespace-nowrap px-3 py-2 text-right tabular-nums text-muted sm:table-cell">
              <time dateTime={p.created_at}>{dateFmt.format(new Date(p.created_at))}</time>
            </td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.adminUsers.title };
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; deleted?: string; sort?: string; dir?: string; role?: string }>;
}) {
  const [{ q = "", deleted, sort: sortParam, dir: dirParam, role: roleParam }, { locale, t }, me] = await Promise.all([
    searchParams,
    getDictionary(),
    getCurrentUser(),
  ]);
  const u = t.adminUsers;
  const supabase = await createClient();
  const term = q.replace(/[%_,()\\*."']/g, " ").trim().slice(0, 40);
  const role = (ROLE_FILTERS as readonly string[]).includes(roleParam ?? "") ? (roleParam as (typeof ROLE_FILTERS)[number]) : "all";

  let query = supabase.from("profiles").select("*").order("created_at", { ascending: false }).limit(300);
  if (term) query = query.or(`display_name.ilike.%${term}%,discord_nickname.ilike.%${term}%`);
  const [{ data: found, error }, { data: requests }, { count: total }] = await Promise.all([
    query,
    supabase.from("profiles").select("*").not("deletion_requested_at", "is", null).order("deletion_requested_at"),
    supabase.from("profiles").select("id", { count: "exact", head: true }),
  ]);
  const dateFmt = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "medium", timeZone: SITE_TIME_ZONE });

  if (error) throw error;
  const all = found;
  const counts = { all: all.length, admin: all.filter((p) => p.role === "admin").length, disabled: all.filter((p) => p.status === "disabled").length };
  const { col, dir } = readSort(sortParam, dirParam, SORTS, ["joined", "desc"]);
  const users = all
    .filter((p) => role === "all" || (role === "admin" ? p.role === "admin" : p.status === "disabled"))
    .sort(
      col === "name"
        ? compareBy(dir, (p) => p.display_name)
        : col === "role"
          ? compareBy(dir, (p) => (p.role === "admin" ? 0 : 1), (p) => p.display_name)
          : compareBy(dir, (p) => p.created_at),
    );
  const qs = (patch: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: q || undefined, role, sort: sortParam, dir: dirParam, ...patch }))
      if (v && !(k === "role" && v === "all")) params.set(k, v);
    const str = params.toString();
    return `/admin/users${str ? `?${str}` : ""}`;
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader title={u.title} count={total ?? undefined}>
        <span className="text-sm text-muted">{u.noEmailNote}</span>
      </PageHeader>
      {deleted && (
        <p role="status" className="text-sm text-success">
          {u.deleted}
        </p>
      )}

      {(requests?.length ?? 0) > 0 && (
        <section className="space-y-2" aria-labelledby="deletion-requests">
          <h2 id="deletion-requests" className="text-sm font-semibold text-warning">
            {u.deletionRequests} · {requests!.length}
          </h2>
          <UsersTable users={requests!} t={t} me={me?.id ?? ""} dateFmt={dateFmt} />
        </section>
      )}

      <section className="space-y-3" aria-labelledby="all-users">
        <h2 id="all-users" className="sr-only">
          {u.all}
        </h2>
        <div className="flex flex-col gap-3">
          <SearchBox
            q={q}
            placeholder={u.search}
            keep={{ role: role === "all" ? undefined : role, sort: sortParam, dir: dirParam }}
            clearHref={qs({ q: undefined })}
            t={t.adminTable}
            className="sm:max-w-lg"
          />
          <nav aria-label={u.role} className="flex flex-wrap gap-2">
            {ROLE_FILTERS.map((f) => (
              <FilterChip
                key={f}
                href={qs({ role: f })}
                active={role === f}
                label={f === "all" ? u.all : f === "admin" ? u.admin : u.disabled}
                count={counts[f]}
              />
            ))}
          </nav>
        </div>
        {users.length === 0 ? (
          q || role !== "all" ? (
            <EmptyState title={t.adminTable.nothingFound} body={u.emptyFiltered} resetHref={qs({ q: undefined, role: "all" })} resetLabel={t.adminTable.resetFilters} />
          ) : (
            <EmptyState title={u.empty} />
          )
        ) : (
          <UsersTable users={users} t={t} me={me?.id ?? ""} dateFmt={dateFmt} sort={{ col, dir, href: (c, d) => qs({ sort: c, dir: d }) }} />
        )}
      </section>
    </div>
  );
}
