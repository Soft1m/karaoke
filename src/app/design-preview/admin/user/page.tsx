/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { Avatar, Badge, Card, CardTitle } from "@/components/ui";
import { UserControls } from "@/app/admin/users/[id]/user-controls";
import { fakeEvent, fakeProfile, fakeQueue } from "../../_data";

export default async function UserPreview() {
  const { t } = await getDictionary();
  const u = t.adminUsers;
  const p = fakeProfile;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <span className="text-sm text-muted">← {u.title}</span>
      <Card className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
        <Avatar url={p.avatar_url} name={p.display_name} size={72} />
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-2xl font-bold">{p.display_name}</h1>
          <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
            <Badge>{u.user}</Badge>
            <Badge tone="success">{u.active}</Badge>
          </div>
          <p className="text-sm text-muted">{u.joined}: 20 лист. 2026 р.</p>
        </div>
      </Card>
      <UserControls profile={p} isSelf={false} isLastAdmin={false} t={t} />
      <Card>
        <CardTitle>{u.applications}</CardTitle>
        <ul className="mt-3 divide-y divide-border">
          <li className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="truncate font-medium">
                {fakeQueue[3].song_title} <span className="text-muted">— {fakeQueue[3].artist}</span>
              </p>
              <p className="text-xs text-muted">{fakeEvent.name}</p>
            </div>
            <Badge>{t.applicationStatus.approved}</Badge>
          </li>
        </ul>
      </Card>
    </div>
  );
}
