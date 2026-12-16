/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import Link from "next/link";
import { getDictionary } from "@/lib/i18n/server";
import { Badge, ButtonLink, PageHeader, cn } from "@/components/ui";
import { fakeAdminQueue } from "../../_data";

const FILTERS = ["all", "pending", "approved", "rejected", "cancelled"] as const;

export default async function AppsPreview() {
  const { t } = await getDictionary();
  const x = t.adminApps;
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader title={x.title}>
        <ButtonLink href="/design-preview/admin/application">+ {x.addManual}</ButtonLink>
      </PageHeader>
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f}
            href="#"
            data-active={f === "all" || undefined}
            className={cn("hw-chip rounded-full border px-3 py-1.5 text-sm", f === "all" ? "border-accent bg-accent/10 text-accent" : "border-border text-muted")}
          >
            {f === "all" ? x.filterAll : t.applicationStatus[f]}
          </Link>
        ))}
      </div>
      <ul className="lcd-panel lcd-rows space-y-2">
        {fakeAdminQueue.map((p, i) => (
          <li key={p.id}>
            <Link href="/design-preview/admin/application" className="lcd-row flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface/90 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{p.owner_display_name}</p>
                <p className="truncate text-sm text-muted">
                  {p.song_title} — {p.artist}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={p.application_status === "pending" ? "warning" : "success"}>{t.applicationStatus[p.application_status]}</Badge>
                <span className="hidden text-xs text-muted sm:inline">{`1${2 - (i % 2)}.12.26, 1${8 + (i % 2)}:${10 + i * 4}`}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
