/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { QueueBoard } from "@/app/admin/queue/queue-board";
import { fakeAdminQueue, fakeEvent } from "../../_data";

export default async function AdminQueuePreview() {
  const { t } = await getDictionary();
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t.adminQueue.title}>
        <span className="text-sm text-muted">{fakeEvent.name}</span>
      </PageHeader>
      <QueueBoard eventId={fakeEvent.id} items={fakeAdminQueue} t={t} />
    </div>
  );
}
