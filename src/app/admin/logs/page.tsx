import { getDictionary } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { format } from "@/lib/i18n/config";
import { Badge, Card, PageHeader } from "@/components/ui";
import type { Json } from "@/lib/supabase/database.types";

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
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader title={l.title}>
        <span className="text-sm text-muted">{format(l.showing, { n: data?.length ?? 0 })}</span>
      </PageHeader>
      {(data?.length ?? 0) === 0 ? (
        <Card className="text-muted">{l.empty}</Card>
      ) : (
        <ul className="lcd-panel divide-y divide-border rounded-lg border border-border bg-surface">
          {data!.map((row) => (
            <li key={row.id} className="grid gap-1 p-3 text-sm sm:grid-cols-[10rem_9rem_12rem_1fr] sm:gap-3">
              <span className="text-muted">{dateFmt.format(new Date(row.created_at))}</span>
              <span className="truncate font-medium">{row.profiles?.display_name ?? l.system}</span>
              <span>
                <Badge tone={tone(row.action)}>{row.action}</Badge>
              </span>
              <span className="break-words text-muted">{summarize(row.details)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
