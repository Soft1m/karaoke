/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { ApplicationForm } from "@/app/me/application/application-form";
import { fakeEvent } from "../_data";
import { PickerPreview } from "./view";

export default async function PickerPage() {
  const { t } = await getDictionary();
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader title={t.application.newTitle}>
        <span className="text-sm text-muted">{fakeEvent.name}</span>
      </PageHeader>
      <PickerPreview t={t.songPicker} />
      <ApplicationForm
        eventId={fakeEvent.id}
        isEdit
        initial={{ performance_type: "solo", song_title: "Зорі над Дніпром", artist: "Лумо-бенд", track_url: "https://youtu.be/k1", additional_notes: "", participants: [] }}
        t={t}
      />
    </div>
  );
}
