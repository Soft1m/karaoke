import type { Metadata } from "next";
import Link from "next/link";
import { getDictionary } from "@/lib/i18n/server";
import { getAdminCurrentEvent, listEventsForAdmin } from "@/lib/data/admin";
import { Badge, ButtonLink, Card, PageHeader, cn } from "@/components/ui";
import { EventForm } from "./event-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.adminEvent.title };
}

export default async function AdminEventPage({ searchParams }: { searchParams: Promise<{ id?: string; new?: string }> }) {
  const [{ id, new: isNew }, { t }, events, current] = await Promise.all([
    searchParams,
    getDictionary(),
    listEventsForAdmin(),
    getAdminCurrentEvent(),
  ]);
  const selected = isNew ? null : (events.find((e) => e.id === id) ?? current);

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
      <div>
        <PageHeader title={selected ? t.adminEvent.title : t.adminEvent.create}>
          {selected && <span className="min-w-0 truncate text-sm text-muted">{selected.name}</span>}
        </PageHeader>
        {!selected && events.length === 0 && <p className="mb-4 text-muted">{t.adminEvent.noEvents}</p>}
        <EventForm event={selected} t={t} />
      </div>
      <aside className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">{t.adminEvent.otherEvents}</h2>
          <ButtonLink href="/admin/event?new=1" size="sm" variant="secondary">
            + {t.adminEvent.create}
          </ButtonLink>
        </div>
        {events.map((e) => (
          <Link key={e.id} href={`/admin/event?id=${e.id}`} className="block">
            <Card className={cn("space-y-1 p-4 transition-colors hover:border-accent/50 sm:p-4", selected?.id === e.id && "border-accent/60")}>
              <p className="truncate font-medium">{e.name}</p>
              <Badge tone={e.status === "live" ? "accent" : e.status === "registration_open" ? "success" : "neutral"}>
                {t.home.status[e.status]}
              </Badge>
            </Card>
          </Link>
        ))}
      </aside>
    </div>
  );
}
