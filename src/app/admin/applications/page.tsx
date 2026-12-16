import Link from "next/link";
import { getDictionary } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminCurrentEvent, listEventsForAdmin } from "@/lib/data/admin";
import { Badge, ButtonLink, Card, PageHeader, cn } from "@/components/ui";
import type { Enums } from "@/lib/supabase/database.types";

const FILTERS = ["all", "pending", "approved", "rejected", "cancelled"] as const;
const tone = { pending: "warning", approved: "success", rejected: "danger", cancelled: "neutral" } as const;

export default async function AdminApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; event?: string }>;
}) {
  const [{ status = "all", event: eventParam }, { locale, t }, events, current] = await Promise.all([
    searchParams,
    getDictionary(),
    listEventsForAdmin(),
    getAdminCurrentEvent(),
  ]);
  const x = t.adminApps;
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
  let query = supabase
    .from("performances")
    .select("id, owner_display_name, owner_user_id, song_title, artist, performance_type, application_status, created_at, performance_participants(display_name)")
    .eq("event_id", event.id)
    .order("created_at", { ascending: false });
  if (status !== "all") query = query.eq("application_status", status as Enums<"application_status">);
  const { data: apps } = await query;
  const dateFmt = new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", { dateStyle: "short", timeStyle: "short" });
  const href = (s: string) => `/admin/applications?status=${s}${eventParam ? `&event=${eventParam}` : ""}`;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader title={x.title}>
        <ButtonLink href={`/admin/applications/new?event=${event.id}`}>+ {x.addManual}</ButtonLink>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2">
        {events.length > 1 && (
          <div className="mr-2 flex flex-wrap gap-1">
            {events.map((e) => (
              <Link
                key={e.id}
                href={`/admin/applications?event=${e.id}&status=${status}`}
                data-active={e.id === event.id || undefined}
                className={cn(
                  "hw-chip rounded-md border px-2.5 py-1 text-xs",
                  e.id === event.id ? "border-accent text-accent" : "border-border text-muted hover:text-text",
                )}
              >
                {e.name}
              </Link>
            ))}
          </div>
        )}
        {FILTERS.map((f) => (
          <Link
            key={f}
            href={href(f)}
            data-active={status === f || undefined}
            className={cn(
              "hw-chip rounded-full border px-3 py-1.5 text-sm",
              status === f ? "border-accent bg-accent/10 text-accent" : "border-border text-muted hover:text-text",
            )}
          >
            {f === "all" ? x.filterAll : t.applicationStatus[f]}
          </Link>
        ))}
      </div>

      {(apps?.length ?? 0) === 0 ? (
        <Card className="text-muted">{x.empty}</Card>
      ) : (
        <ul className="lcd-panel lcd-rows space-y-2">
          {apps!.map((p) => (
            <li key={p.id}>
              <Link
                href={`/admin/applications/${p.id}`}
                className="lcd-row flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface/90 p-3 hover:border-accent/50"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {p.owner_display_name}
                    {p.performance_participants.length > 0 && (
                      <span className="font-normal text-muted"> + {p.performance_participants.map((x) => x.display_name).join(", ")}</span>
                    )}
                  </p>
                  <p className="truncate text-sm text-muted">
                    {p.song_title} — {p.artist}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {p.performance_type !== "solo" && <Badge>{t.performanceType[p.performance_type]}</Badge>}
                  <Badge tone={tone[p.application_status]}>{t.applicationStatus[p.application_status]}</Badge>
                  <span className="hidden text-xs text-muted sm:inline">{dateFmt.format(new Date(p.created_at))}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
