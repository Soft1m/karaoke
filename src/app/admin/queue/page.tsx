import type { Metadata } from "next";
import { getDictionary } from "@/lib/i18n/server";
import { getAdminCurrentEvent } from "@/lib/data/admin";
import { getAdminQueue } from "@/lib/data/queue";
import { ButtonLink, Card, PageHeader } from "@/components/ui";
import { RealtimeRefresh } from "@/components/features/realtime-refresh";
import { QueueBoard } from "./queue-board";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.adminQueue.title };
}

export default async function AdminQueuePage() {
  const [{ t }, event] = await Promise.all([getDictionary(), getAdminCurrentEvent()]);
  if (!event) {
    return (
      <Card className="space-y-3">
        <p className="text-muted">{t.adminQueue.noEvent}</p>
        <ButtonLink href="/admin/event?new=1">{t.adminEvent.create}</ButtonLink>
      </Card>
    );
  }
  const items = await getAdminQueue(event.id);
  return (
    <div className="mx-auto max-w-4xl">
      <RealtimeRefresh eventId={event.id} />
      <PageHeader title={t.adminQueue.title}>
        <span className="text-sm text-muted">{event.name}</span>
      </PageHeader>
      <QueueBoard eventId={event.id} items={items} t={t} />
    </div>
  );
}
