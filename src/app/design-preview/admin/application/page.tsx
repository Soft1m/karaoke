/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { AdminApplicationForm } from "@/app/admin/applications/admin-application-form";
import { fakeAdminQueue, fakeEvent } from "../../_data";

export default async function AdminAppPreview() {
  const { t } = await getDictionary();
  const p = fakeAdminQueue[2];
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <span className="text-sm text-muted">{t.adminApps.back}</span>
      <PageHeader title={t.adminApps.editTitle} />
      <AdminApplicationForm
        t={t}
        initial={{
          id: p.id,
          event_id: fakeEvent.id,
          owner_user_id: p.owner_user_id,
          owner_display_name: p.owner_display_name,
          performance_type: "solo",
          song_title: p.song_title,
          artist: p.artist,
          track_url: p.track_url,
          additional_notes: p.additional_notes ?? "",
          application_status: "approved",
          participants: [],
        }}
      />
    </div>
  );
}
