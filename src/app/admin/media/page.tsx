import Link from "next/link";
import { getDictionary } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminCurrentEvent } from "@/lib/data/admin";
import { Badge, ButtonLink, Card, PageHeader } from "@/components/ui";
import { LinkEditor } from "./link-editor";
import { EmptyState, SearchBox } from "../data-table";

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
  const { data } = await supabase
    .from("performances")
    .select("id, song_title, artist, track_url, source_platform, owner_display_name, created_at, application_status, performance_participants(display_name)")
    .eq("event_id", event.id)
    .neq("application_status", "cancelled")
    .order("created_at", { ascending: false });

  const term = q.trim().toLowerCase();
  const rows = (data ?? []).filter(
    (r) =>
      !term ||
      [r.song_title, r.artist, r.owner_display_name, ...r.performance_participants.map((p) => p.display_name)].some((v) =>
        v.toLowerCase().includes(term),
      ),
  );
  const dateFmt = new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", { dateStyle: "short", timeStyle: "short" });

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader title={m.title} count={data?.length ?? 0}>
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
        <div className="lcd-panel overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[44rem] text-sm">
            <thead className="bg-surface-2 text-left text-xs uppercase tracking-wider text-muted">
              <tr>
                <th className="px-3 py-3">{m.song}</th>
                <th className="px-3 py-3">{m.performer}</th>
                <th className="px-3 py-3">{m.platform}</th>
                <th className="px-3 py-3">{m.link}</th>
                <th className="px-3 py-3">{m.submitted}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-border bg-surface align-top">
                  <td className="px-3 py-3">
                    <Link href={`/admin/applications/${r.id}`} className="font-semibold hover:text-accent">
                      {r.song_title}
                    </Link>
                    <p className="text-muted">{r.artist}</p>
                  </td>
                  <td className="px-3 py-3">
                    {r.owner_display_name}
                    {r.performance_participants.length > 0 && (
                      <p className="text-xs text-muted">+ {r.performance_participants.map((p) => p.display_name).join(", ")}</p>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <Badge>{r.source_platform}</Badge>
                  </td>
                  <td className="px-3 py-3">
                    <LinkEditor id={r.id} url={r.track_url} t={m} />
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-muted">{dateFmt.format(new Date(r.created_at))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
