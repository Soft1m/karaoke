/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { Badge, ButtonLink, Card, PageHeader, cn } from "@/components/ui";
import { EventForm } from "@/app/admin/event/event-form";
import { fakeEvent } from "../../_data";

export default async function EventPreview() {
  const { t } = await getDictionary();
  const events = [fakeEvent, { ...fakeEvent, id: "x2", name: "Осінній караоке-вечір 2026", status: "completed" as const }];
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
      <div>
        <PageHeader title={fakeEvent.name} />
        <EventForm event={fakeEvent} t={t} />
      </div>
      <aside className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">{t.adminEvent.otherEvents}</h2>
          <ButtonLink href="#" size="sm" variant="secondary">
            + {t.adminEvent.create}
          </ButtonLink>
        </div>
        {events.map((e) => (
          <Card key={e.id} className={cn("space-y-1 p-4 sm:p-4", e.id === fakeEvent.id && "border-accent/60")}>
            <p className="truncate font-medium">{e.name}</p>
            <Badge tone={e.status === "live" ? "accent" : "neutral"}>{t.home.status[e.status]}</Badge>
          </Card>
        ))}
      </aside>
    </div>
  );
}
