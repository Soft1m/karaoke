import { getDictionary } from "@/lib/i18n/server";
import { Card, PageHeader } from "@/components/ui";

// Phase 2: live realtime queue.
export default async function QueuePage() {
  const { t } = await getDictionary();
  return (
    <div>
      <PageHeader title={t.nav.queue} />
      <Card className="text-muted">{t.placeholders.queue}</Card>
    </div>
  );
}
