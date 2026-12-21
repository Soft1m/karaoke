/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import Link from "next/link";
import { getDictionary } from "@/lib/i18n/server";
import { Badge, ButtonLink, PageHeader, cn } from "@/components/ui";
import { DataTable, EmptyState, FilterChip, SearchBox, rowClass, stretchedLink, theadClass } from "@/app/admin/data-table";
import { StatusActions, StatusAnnouncer } from "@/app/admin/applications/status-actions";
import { fakeAdminQueue } from "../../_data";

const FILTERS = ["all", "pending", "approved", "rejected", "cancelled"] as const;
const tone = { pending: "warning", approved: "success", rejected: "danger", cancelled: "neutral" } as const;
const B = "/design-preview/admin/applications";

export default async function AppsPreview({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const [{ q = "", status = "all" }, { t }] = await Promise.all([searchParams, getDictionary()]);
  const x = t.adminApps;
  // Two pending rows so the inline Approve / Reject keys are visible.
  const all = fakeAdminQueue.map((p, i) => (i === 5 ? { ...p, application_status: "pending" as const } : p));
  const term = q.trim().toLocaleLowerCase();
  const found = all.filter((p) => !term || [p.owner_display_name, p.song_title, p.artist].some((v) => v.toLocaleLowerCase().includes(term)));
  const apps = found.filter((p) => status === "all" || p.application_status === status);
  const href = (patch: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: q || undefined, status, ...patch })) if (v && !(k === "status" && v === "all")) params.set(k, v);
    return `${B}${params.size ? `?${params}` : ""}`;
  };
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader title={x.title} count={all.length}>
        <ButtonLink href="/design-preview/admin/application">+ {x.addManual}</ButtonLink>
      </PageHeader>
      <div className="flex flex-col gap-3">
        <SearchBox q={q} placeholder={x.search} keep={{ status: status === "all" ? undefined : status }} clearHref={href({ q: undefined })} t={t.adminTable} className="sm:max-w-lg" />
        <nav aria-label={x.status} className="flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => (
            <FilterChip
              key={f}
              href={href({ status: f })}
              active={status === f}
              label={f === "all" ? x.filterAll : t.applicationStatus[f]}
              count={f === "all" ? found.length : found.filter((p) => p.application_status === f).length}
            />
          ))}
        </nav>
      </div>
      <StatusAnnouncer />
      {apps.length === 0 ? (
        <EmptyState title={t.adminTable.nothingFound} body={x.emptyFiltered} resetHref={B} resetLabel={t.adminTable.resetFilters} />
      ) : (
        <DataTable>
          <thead className={theadClass}>
            <tr>
              <th scope="col" className="px-3 py-2.5 font-semibold">{x.owner}</th>
              <th scope="col" className="hidden px-3 py-2.5 font-semibold sm:table-cell">{t.adminMedia.song}</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">{x.status}</th>
            </tr>
          </thead>
          <tbody>
            {apps.map((p) => (
              <tr key={p.id} className={rowClass}>
                <td className="max-w-0 px-3 py-2.5 sm:w-[35%]">
                  <Link href="/design-preview/admin/application" className={cn("block truncate font-semibold", stretchedLink)}>
                    {p.owner_display_name}
                  </Link>
                  <span className="block truncate text-muted sm:hidden">
                    {p.song_title} — {p.artist}
                  </span>
                </td>
                <td className="hidden max-w-0 px-3 py-2.5 sm:table-cell">
                  <span className="block truncate">{p.song_title}</span>
                  <span className="block truncate text-xs text-muted">{p.artist}</span>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5">
                  <Badge tone={tone[p.application_status]}>{t.applicationStatus[p.application_status]}</Badge>
                  {p.application_status === "pending" && <StatusActions id={p.id} name={p.owner_display_name} t={x} />}
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </div>
  );
}
