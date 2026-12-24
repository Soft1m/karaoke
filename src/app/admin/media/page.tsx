import type { Metadata } from "next";
import Link from "next/link";
import { getDictionary } from "@/lib/i18n/server";
import { SITE_TIME_ZONE, intlLocale } from "@/lib/i18n/config";
import { createClient } from "@/lib/supabase/server";
import { getAdminCurrentEvent } from "@/lib/data/admin";
import { Badge, ButtonLink, Card, PageHeader, cn } from "@/components/ui";
import { LinkEditor } from "./link-editor";
import { DataTable, EmptyState, SearchBox, theadClass } from "../data-table";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.adminMedia.title };
}

export default async function AdminMediaPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [{ q = "" }, { locale, t }, event] = await Promise.all([searchParams, getDictionary(), getAdminCurrentEvent()]);
  const m = t.adminMedia;
  if (!event) {
    return (
      <Card className="space-y-3">
        <p className="text-muted">{t.adminQueue.noEvent}</p>
        <ButtonLink href="/admin/event?new=1">{t.adminEvent.create}</ButtonLink>
      </Card>
    );
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("performances")
    .select("id, song_title, artist, track_url, source_platform, owner_display_name, created_at, application_status, performance_participants(display_name)")
    .eq("event_id", event.id)
    .neq("application_status", "cancelled")
    .order("created_at", { ascending: false });
  if (error) throw error;

  const term = q.trim().toLowerCase();
  const rows = data.filter(
    (r) =>
      !term ||
      [r.song_title, r.artist, r.owner_display_name, ...r.performance_participants.map((p) => p.display_name)].some((v) =>
        v.toLowerCase().includes(term),
      ),
  );
  const dateFmt = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "short", timeStyle: "short", timeZone: SITE_TIME_ZONE });

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader title={m.title} count={data.length}>
        <ButtonLink href={`/admin/applications/new?event=${event.id}`} variant="secondary" size="sm">
          + {t.adminApps.addManual}
        </ButtonLink>
      </PageHeader>
      <p className="text-sm text-muted">{m.note}</p>
      <SearchBox q={q.trim()} placeholder={m.search} keep={{}} clearHref="/admin/media" t={t.adminTable} className="sm:max-w-lg" />

      {rows.length === 0 ? (
        term ? (
          <EmptyState title={t.adminTable.nothingFound} body={m.emptyFiltered} resetHref="/admin/media" resetLabel={t.adminTable.clearSearch} />
        ) : (
          <EmptyState title={m.empty} body={m.emptyBody} />
        )
      ) : (
        <DataTable>
          <caption className="sr-only">
            {m.title} · {event.name}
          </caption>
          {/* Phones: every row becomes one column (song, performer, link) instead of a table that scrolls sideways */}
          <thead className={cn(theadClass, "max-sm:hidden")}>
            <tr>
              <th scope="col" className="px-3 py-2.5 font-semibold">{m.song}</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">{m.performer}</th>
              <th scope="col" className="hidden px-3 py-2.5 font-semibold lg:table-cell">{m.platform}</th>
              <th scope="col" className="px-3 py-2.5 font-semibold">{m.link}</th>
              <th scope="col" className="hidden px-3 py-2.5 text-right font-semibold md:table-cell">{m.submitted}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-border align-top transition-colors hover:bg-accent/5 max-sm:block max-sm:py-2 max-sm:first:border-t-0">
                <td className="px-3 py-2.5 [overflow-wrap:anywhere] max-sm:block max-sm:py-1">
                  <Link href={`/admin/applications/${r.id}`} className="font-semibold hover:text-accent">
                    {r.song_title}
                  </Link>
                  <p className="text-muted">{r.artist}</p>
                </td>
                <td className="px-3 py-2.5 [overflow-wrap:anywhere] max-sm:block max-sm:py-1">
                  {r.owner_display_name}
                  {r.performance_participants.length > 0 && (
                    <p className="text-xs text-muted">+ {r.performance_participants.map((p) => p.display_name).join(", ")}</p>
                  )}
                </td>
                <td className="hidden px-3 py-2.5 lg:table-cell">
                  <Badge>{r.source_platform}</Badge>
                </td>
                <td className="px-3 py-2.5 max-sm:block max-sm:py-1">
                  <LinkEditor id={r.id} url={r.track_url} song={r.song_title} t={m} />
                </td>
                <td className="hidden whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-muted md:table-cell">
                  <time dateTime={r.created_at}>{dateFmt.format(new Date(r.created_at))}</time>
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </div>
  );
}
