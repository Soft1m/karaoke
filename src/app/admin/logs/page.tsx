import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { SITE_TIME_ZONE, format, intlLocale } from "@/lib/i18n/config";
import { Badge, PageHeader } from "@/components/ui";
import type { Json } from "@/lib/supabase/database.types";
import { DataTable, EmptyState, theadClass } from "../data-table";

const LIMIT = 300;

const MAX_FIELDS = 6;
const MAX_VALUE = 80;
/** A saved event description can be 5000 characters; the log needs only the gist. */
const brief = (v: Json | undefined) => {
  const s = typeof v === "string" ? v : (JSON.stringify(v) ?? "");
  return s.length > MAX_VALUE ? `${s.slice(0, MAX_VALUE)}…` : s;
};

/** Short human-readable summary of a log's details. */
function summarize(details: Json): string {
  if (!details || typeof details !== "object" || Array.isArray(details)) return "";
  const all = Object.entries(details);
  const text = all
    .slice(0, MAX_FIELDS)
    .map(([k, v]) => {
      if (v && typeof v === "object" && !Array.isArray(v) && "from" in v && "to" in v) {
        return `${k}: ${brief(v.from)} → ${brief(v.to)}`;
      }
      return `${k}: ${brief(v)}`;
    })
    .join(" · ");
  return all.length > MAX_FIELDS ? `${text} · …` : text;
}

function tone(action: string) {
  if (action.includes("delete") || action.includes("reset")) return "danger" as const;
  if (action.startsWith("results") || action.startsWith("voting")) return "violet" as const;
  if (action.startsWith("queue")) return "accent" as const;
  return "neutral" as const;
}

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.adminLogs.title };
}

export default async function AdminLogsPage() {
  const { locale, t } = await getDictionary();
  const l = t.adminLogs;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("admin_activity_logs")
    .select("id, action, entity_id, details, created_at, profiles(display_name)")
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (error) throw error;
  const names: Record<string, string> = l.actions;
  // Direct edits (approve / reject, a changed link) log only the changed fields, so add which performance it was.
  const ids = [...new Set(data.filter((r) => r.action === "performances.update" && r.entity_id).map((r) => r.entity_id!))].slice(0, 100);
  const { data: perfs } = ids.length ? await supabase.from("performances").select("id, owner_display_name, song_title").in("id", ids) : { data: [] };
  const subject = new Map((perfs ?? []).map((p) => [p.id, `${p.owner_display_name} — ${p.song_title}`]));
  const dateFmt = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "short", timeStyle: "medium", timeZone: SITE_TIME_ZONE });

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PageHeader title={l.title}>
        <span className="text-sm text-muted">{format(l.showing, { n: data.length })}</span>
      </PageHeader>
      {data.length === 0 ? (
        <EmptyState title={l.empty} />
      ) : (
        <DataTable>
          <caption className="sr-only">{l.title}</caption>
          <thead className={theadClass}>
            <tr>
              <th scope="col" className="px-3 py-2.5 font-semibold">
                {l.when}
              </th>
              <th scope="col" className="px-3 py-2.5 font-semibold">
                {l.who}
              </th>
              <th scope="col" className="px-3 py-2.5 font-semibold">
                {l.action}
              </th>
              <th scope="col" className="hidden px-3 py-2.5 font-semibold md:table-cell">
                {l.details}
              </th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => {
              const details = [subject.get(row.entity_id ?? ""), summarize(row.details)].filter(Boolean).join(" · ");
              return (
                <tr key={row.id} className="border-t border-border align-top">
                  <td className="px-3 py-2 tabular-nums text-muted sm:whitespace-nowrap">
                    <time dateTime={row.created_at}>{dateFmt.format(new Date(row.created_at))}</time>
                  </td>
                  <td className="max-w-[10rem] truncate px-3 py-2 font-medium">{row.profiles?.display_name ?? l.system}</td>
                  <td className="px-3 py-2">
                    <Badge tone={tone(row.action)}>{names[row.action] ?? row.action}</Badge>
                    {/* Phones: details under the action instead of a 4th column */}
                    {details && <p className="mt-1 font-mono text-xs text-muted [overflow-wrap:anywhere] md:hidden">{details}</p>}
                  </td>
                  <td className="hidden px-3 py-2 font-mono text-xs text-muted [overflow-wrap:anywhere] md:table-cell">{details}</td>
                </tr>
              );
            })}
          </tbody>
        </DataTable>
      )}
    </div>
  );
}
