/** DESIGN PREVIEW SCAFFOLDING — admin Stage mixer (connected state). Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { MixerPreview } from "./view";

export default async function MixerPreviewPage() {
  const { t } = await getDictionary();
  return (
    <div className="space-y-4">
      <PageHeader title={t.live.stageTitle} />
      <MixerPreview t={t.live} />
    </div>
  );
}
