/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { Badge, ButtonLink, Input, PageHeader } from "@/components/ui";
import { LinkEditor } from "@/app/admin/media/link-editor";
import { fakeAdminQueue } from "../../_data";

export default async function MediaPreview() {
  const { t } = await getDictionary();
  const m = t.adminMedia;
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader title={m.title}>
        <ButtonLink href="#" variant="secondary" size="sm">
          + {t.adminApps.addManual}
        </ButtonLink>
      </PageHeader>
      <p className="text-sm text-muted">{m.note}</p>
      <Input name="q" type="search" placeholder={m.search} aria-label={m.search} className="sm:max-w-md" />
      <div className="lcd-panel overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[44rem] text-sm">
          <thead className="bg-surface-2 text-left text-xs uppercase tracking-wider text-muted">
            <tr>
              <th className="px-3 py-3">{m.song}</th>
              <th className="px-3 py-3">{m.performer}</th>
              <th className="px-3 py-3">{m.platform}</th>
              <th className="px-3 py-3">{m.link}</th>
              <th className="px-3 py-3">{m.submitted}</th>
            </tr>
          </thead>
          <tbody>
            {fakeAdminQueue.slice(0, 6).map((r, i) => (
              <tr key={r.id} className="border-t border-border bg-surface align-top">
                <td className="px-3 py-3">
                  <span className="font-semibold">{r.song_title}</span>
                  <p className="text-muted">{r.artist}</p>
                </td>
                <td className="px-3 py-3">{r.owner_display_name}</td>
                <td className="px-3 py-3">
                  <Badge>{r.source_platform}</Badge>
                </td>
                <td className="px-3 py-3">
                  <LinkEditor id={r.id} url={r.track_url} song={r.song_title} t={m} />
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-muted">{`1${2 + (i % 3)}.12.26`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
