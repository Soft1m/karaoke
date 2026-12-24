import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/server";
import { getActiveEvent } from "@/lib/data/events";
import { getQueue } from "@/lib/data/queue";
import { getCurrentUser } from "@/lib/data/session";
import { Card, PageHeader } from "@/components/ui";
import { QueueSections } from "@/components/features/queue-sections";
import { RealtimeRefresh } from "@/components/features/realtime-refresh";
import { YourTurnBanner } from "@/components/features/your-turn-banner";
import { PlaylistWindow } from "@/components/player/playlist-window";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.queue.title };
}

export default async function QueuePage() {
  const [{ t }, event, current] = await Promise.all([getDictionary(), getActiveEvent(), getCurrentUser()]);
  if (!event) {
    return (
      <div>
        <PageHeader title={t.queue.title} />
        <Card className="text-muted">{t.placeholders.queue}</Card>
      </div>
    );
  }
  const items = await getQueue(event.id);
  return (
    <div className="mx-auto max-w-3xl">
      <RealtimeRefresh eventId={event.id} />
      <PageHeader title={t.queue.title}>
        {/* The retro design shows the name in the playlist window's title bar, right under this heading. */}
        <span className="not-e text-lg font-semibold text-muted">{event.name}</span>
      </PageHeader>
      <div className="mb-6">
        <YourTurnBanner items={items} userId={current?.id} t={t} />
      </div>
      <div className="not-e">
        <QueueSections items={items} t={t} currentUserId={current?.id} />
      </div>
      <PlaylistWindow
        items={items}
        t={t}
        title={event.name}
        currentUserId={current?.id}
        links={current ? [{ href: "/me/application", label: t.application.title }] : []}
      />
    </div>
  );
}
