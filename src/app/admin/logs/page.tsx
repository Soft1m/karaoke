import { getDictionary } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { format } from "@/lib/i18n/config";
import { Badge, PageHeader } from "@/components/ui";
import type { Json } from "@/lib/supabase/database.types";
import { DataTable, EmptyState, theadClass } from "../data-table";

const LIMIT = 300;

/** Short human-readable summary of a log's details. */
function summarize(details: Json): string {
  if (!details || typeof details !== "object" || Array.isArray(details)) return "";
  return Object.entries(details)
    .slice(0, 6)
    .map(([k, v]) => {
      if (v && typeof v === "object" && !Array.isArray(v) && "from" in v && "to" in v) {
        return `${k}: ${JSON.stringify(v.from)} → ${JSON.stringify(v.to)}`;
      }
      return `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`;
    })
    .join(" · ");
}

function tone(action: string) {
  if (action.includes("delete") || action.includes("reset")) return "danger" as const;
  if (action.startsWith("results") || action.startsWith("voting")) return "violet" as const;
  if (action.startsWith("queue")) return "accent" as const;
  return "neutral" as const;
}

export default async function AdminLogsPage() {
  const { locale, t } = await getDictionary();
  const l = t.adminLogs;
  const supabase = await createClient();
  const { data } = await supabase
    .from("admin_activity_logs")
    .select("id, action, entity_type, details, created_at, profiles(display_name)")
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  const dateFmt = new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", { dateStyle: "short", timeStyle: "medium" });

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PageHeader title={l.title}>
        <span className="text-sm text-muted">{format(l.showing, { n: data?.length ?? 0 })}</span>
      </PageHeader>
      {(data?.length ?? 0) === 0 ? (
        <EmptyState title={l.empty} />
      ) : (
        <DataTable>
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
            {data!.map((row) => {
              const details = summarize(row.details);
              return (
                <tr key={row.id} className="border-t border-border align-top">
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted">
                    <time dateTime={row.created_at}>{dateFmt.format(new Date(row.created_at))}</time>
                  </td>
                  <td className="max-w-[10rem] truncate px-3 py-2 font-medium">{row.profiles?.display_name ?? l.system}</td>
                  <td className="px-3 py-2">
                    <Badge tone={tone(row.action)} className="font-mono">
                      {row.action}
                    </Badge>
                    {row.entity_type && <span className="ml-2 text-xs text-muted">{row.entity_type}</span>}
                    {/* Phones: details under the action instead of a 4th column */}
                    {details && <p className="mt-1 break-words font-mono text-xs text-muted md:hidden">{details}</p>}
                  </td>
                  <td className="hidden break-words px-3 py-2 font-mono text-xs text-muted md:table-cell">{details}</td>
                </tr>
              );
            })}
          </tbody>
        </DataTable>
      )}
    </div>
  );
}
