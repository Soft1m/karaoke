/** DESIGN PREVIEW SCAFFOLDING — admin Stage page (idle; LiveKit is not connected here). Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { HostStage } from "@/app/admin/stage/host-stage";

export default async function StagePreview() {
  const { t } = await getDictionary();
  return (
    <div className="space-y-4">
      <PageHeader title={t.live.stageTitle} />
      <HostStage t={t.live} k={t.karaoke} />
    </div>
  );
}
