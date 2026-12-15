/** DESIGN PREVIEW SCAFFOLDING — the application form (empty, new). Remove before shipping. Never submit it. */
import { getDictionary } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { ApplicationForm } from "@/app/me/application/application-form";
import { fakeEvent } from "../_data";

export default async function ApplicationPreview() {
  const { t } = await getDictionary();
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader title={t.application.newTitle}>
        <span className="text-sm text-muted">{fakeEvent.name}</span>
      </PageHeader>
      <ApplicationForm
        eventId={fakeEvent.id}
        isEdit={false}
        initial={{ performance_type: "solo", song_title: "", artist: "", track_url: "", additional_notes: "", participants: [] }}
        t={t}
      />
    </div>
  );
}
