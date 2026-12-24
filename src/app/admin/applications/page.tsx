import type { Metadata } from "next";
import Link from "next/link";
import { getDictionary } from "@/lib/i18n/server";
import { SITE_TIME_ZONE, intlLocale } from "@/lib/i18n/config";
import { createClient } from "@/lib/supabase/server";
import { getAdminCurrentEvent, listEventsForAdmin } from "@/lib/data/admin";
import { Badge, ButtonLink, Card, PageHeader, cn } from "@/components/ui";
import { DataTable, EmptyState, FilterChip, SearchBox, SortHeader, compareBy, readSort, rowClass, stretchedLink, theadClass, type SortDir } from "../data-table";
import { RealtimeRefresh } from "@/components/features/realtime-refresh";
import { StatusActions, StatusAnnouncer } from "./status-actions";

const FILTERS = ["all", "pending", "approved", "rejected", "cancelled"] as const;
const SORTS = ["name", "song", "status", "date"] as const;
const tone = { pending: "warning", approved: "success", rejected: "danger", cancelled: "neutral" } as const;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.adminApps.title };
}

export default async function AdminApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; event?: string; sort?: string; dir?: string; q?: string }>;
}) {
  const [{ status: statusParam, event: eventParam, sort: sortParam, dir: dirParam, q: qParam = "" }, { locale, t }, events, current] = await Promise.all([
    searchParams,
    getDictionary(),
    listEventsForAdmin(),
    getAdminCurrentEvent(),
  ]);
  const x = t.adminApps;
  const status = (FILTERS as readonly string[]).includes(statusParam ?? "") ? (statusParam as (typeof FILTERS)[number]) : "all";
  const event = events.find((e) => e.id === eventParam) ?? current;
  if (!event) {
    return (
      <Card className="space-y-3">
        <p className="text-muted">{t.adminQueue.noEvent}</p>
        <ButtonLink href="/admin/event?new=1">{t.adminEvent.create}</ButtonLink>
      </Card>
    );
  }

  const supabase = await createClient();
  // One query for the whole event: the chips show a count per status, filtering and sorting happen here.
  const { data, error } = await supabase
    .from("performances")
    .select("id, owner_display_name, owner_user_id, song_title, artist, performance_type, application_status, created_at, performance_participants(display_name)")
    .eq("event_id", event.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const all = data;
  // Search: name (incl. co-performers) or song / artist, case-insensitive. Chip counts follow the search.
  const q = qParam.trim().slice(0, 60);
  const term = q.toLocaleLowerCase();
  const found = term
    ? all.filter((p) =>
        [p.owner_display_name, p.song_title, p.artist, ...p.performance_participants.map((x) => x.display_name)].some((v) =>
          v.toLocaleLowerCase().includes(term),
        ),
      )
    : all;
  const counts = Object.fromEntries(FILTERS.map((f) => [f, f === "all" ? found.length : found.filter((p) => p.application_status === f).length]));
  const { col, dir } = readSort(sortParam, dirParam, SORTS, ["date", "desc"]);
  const statusOrder = { pending: 0, approved: 1, rejected: 2, cancelled: 3 } as const;
  const apps = found
    .filter((p) => status === "all" || p.application_status === status)
    .sort(
      col === "name"
        ? compareBy(dir, (p) => p.owner_display_name)
        : col === "song"
          ? compareBy(dir, (p) => p.song_title, (p) => p.artist)
          : col === "status"
            ? compareBy(dir, (p) => statusOrder[p.application_status], (p) => p.created_at)
            : compareBy(dir, (p) => p.created_at),
    );
  const dateFmt = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "short", timeStyle: "short", timeZone: SITE_TIME_ZONE });
  const qs = (patch: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    const merged = { event: eventParam, status, sort: sortParam, dir: dirParam, q: q || undefined, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v && !(k === "status" && v === "all")) params.set(k, v);
    const str = params.toString();
    return `/admin/applications${str ? `?${str}` : ""}`;
  };
  const sortHref = (c: string, d: SortDir) => qs({ sort: c, dir: d });

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <RealtimeRefresh eventId={event.id} />
      <PageHeader title={x.title} count={all.length}>
        <ButtonLink href={`/admin/applications/new?event=${event.id}`}>+ {x.addManual}</ButtonLink>
      </PageHeader>

      {events.length > 1 && (
        <nav aria-label={t.adminEvent.otherEvents} className="flex flex-wrap gap-1">
          {events.map((e) => (
            <FilterChip key={e.id} href={qs({ event: e.id })} active={e.id === event.id} label={e.name} />
          ))}
        </nav>
      )}
      <div className="flex flex-col gap-3">
        <SearchBox
          q={q}
          placeholder={x.search}
          keep={{ event: eventParam, status: status === "all" ? undefined : status, sort: sortParam, dir: dirParam }}
          clearHref={qs({ q: undefined })}
          t={t.adminTable}
          className="sm:max-w-lg"
        />
        <nav aria-label={x.status} className="flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => (
            <FilterChip key={f} href={qs({ status: f })} active={status === f} label={f === "all" ? x.filterAll : t.applicationStatus[f]} count={counts[f]} />
          ))}
        </nav>
      </div>
      <StatusAnnouncer />

      {apps.length === 0 ? (
        all.length === 0 ? (
          <EmptyState title={x.empty} body={x.emptyBody}>
            <ButtonLink href={`/admin/applications/new?event=${event.id}`} variant="secondary">
              + {x.addManual}
            </ButtonLink>
          </EmptyState>
        ) : (
          <EmptyState
            title={t.adminTable.nothingFound}
            body={x.emptyFiltered}
            resetHref={qs({ status: "all", q: undefined })}
            resetLabel={t.adminTable.resetFilters}
          />
        )
      ) : (
        <DataTable>
          <caption className="sr-only">
            {x.title} · {event.name}
          </caption>
          <thead className={theadClass}>
            <tr>
              <SortHeader label={x.owner} col="name" current={col} dir={dir} href={sortHref} />
              <SortHeader label={t.adminMedia.song} col="song" current={col} dir={dir} href={sortHref} className="hidden sm:table-cell" />
              <SortHeader label={x.status} col="status" current={col} dir={dir} href={sortHref} />
              <SortHeader label={x.submitted} col="date" current={col} dir={dir} href={sortHref} defaultDir="desc" className="hidden text-right md:table-cell" />
            </tr>
          </thead>
          <tbody>
            {apps.map((p) => (
              <tr key={p.id} className={rowClass}>
                <td className="max-w-0 px-3 py-2.5 sm:w-[30%]">
                  <Link href={`/admin/applications/${p.id}`} className={cn("block min-w-11 truncate font-semibold", stretchedLink)}>
                    {p.owner_display_name}
                  </Link>
                  {p.performance_participants.length > 0 && (
                    <span className="block truncate text-xs text-muted">+ {p.performance_participants.map((x) => x.display_name).join(", ")}</span>
                  )}
                  {/* Phones: the song goes under the name instead of its own column */}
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
                  {p.performance_type !== "solo" && <span className="ml-2 text-xs text-muted">{t.performanceType[p.performance_type]}</span>}
                  {p.application_status === "pending" && <StatusActions id={p.id} name={p.owner_display_name} t={x} />}
                </td>
                <td className="hidden whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-muted md:table-cell">
                  <time dateTime={p.created_at}>{dateFmt.format(new Date(p.created_at))}</time>
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </div>
  );
}
