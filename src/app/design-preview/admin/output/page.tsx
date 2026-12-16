/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
// The stage output window before it connects (start button). The connected view is /design-preview/stage-window.
import { getDictionary } from "@/lib/i18n/server";
import { HostStage } from "@/app/admin/stage/host-stage";

export default async function OutputPreview() {
  const { t } = await getDictionary();
  return <HostStage t={t.live} k={t.karaoke} variant="output" />;
}
