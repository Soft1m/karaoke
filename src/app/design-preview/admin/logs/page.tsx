/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { format } from "@/lib/i18n/config";
import { Badge, PageHeader } from "@/components/ui";

const rows = [
  ["15.12.26, 21:14:02", "Admin Лумо", "queue.set_status", "accent", "status: \"next\" → \"performing\" · song: Зорі над Дніпром"],
  ["15.12.26, 21:10:47", "Admin Лумо", "voting.open", "violet", "event: Голос Лумобота 2026"],
  ["15.12.26, 20:58:13", "Admin Лумо", "application.review", "neutral", "decision: approved · song: Bohemian Rhapsody"],
  ["15.12.26, 20:41:30", "Admin Лумо", "queue.reorder", "accent", "count: 7"],
  ["14.12.26, 22:03:11", "Admin Лумо", "vote.delete", "danger", "rating: 1 · voter: test_user"],
] as const;

export default async function LogsPreview() {
  const { t } = await getDictionary();
  const l = t.adminLogs;
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader title={l.title}>
        <span className="text-sm text-muted">{format(l.showing, { n: rows.length })}</span>
      </PageHeader>
      <ul className="lcd-panel divide-y divide-border rounded-lg border border-border bg-surface">
        {rows.map(([d, who, action, tone, details]) => (
          <li key={d} className="grid gap-1 p-3 text-sm sm:grid-cols-[10rem_9rem_12rem_1fr] sm:gap-3">
            <span className="text-muted">{d}</span>
            <span className="truncate font-medium">{who}</span>
            <span>
              <Badge tone={tone}>{action}</Badge>
            </span>
            <span className="break-words text-muted">{details}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
