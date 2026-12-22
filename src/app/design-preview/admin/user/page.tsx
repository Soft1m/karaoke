/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { Avatar, Badge, Card, CardTitle } from "@/components/ui";
import { UserControls } from "@/app/admin/users/[id]/user-controls";
import { fakeEvent, fakeProfile, fakeQueue } from "../../_data";

/** ?as=admin | self (your own admin account) | disabled — to see every confirmation variant. */
export default async function UserPreview({ searchParams }: { searchParams: Promise<{ as?: string }> }) {
  const [{ as }, { t }] = await Promise.all([searchParams, getDictionary()]);
  const u = t.adminUsers;
  const p = {
    ...fakeProfile,
    role: as === "admin" || as === "self" ? ("admin" as const) : fakeProfile.role,
    status: as === "disabled" ? ("disabled" as const) : fakeProfile.status,
  };
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <span className="text-sm text-muted">← {u.title}</span>
      <Card className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
        <Avatar url={p.avatar_url} name={p.display_name} size={72} />
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-2xl font-bold">{p.display_name}</h1>
          <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
            <Badge tone={p.role === "admin" ? "accent" : "neutral"}>{p.role === "admin" ? u.admin : u.user}</Badge>
            <Badge tone={p.status === "active" ? "success" : "danger"}>{p.status === "active" ? u.active : u.disabled}</Badge>
          </div>
          <p className="text-sm text-muted">{u.joined}: 20 лист. 2026 р.</p>
        </div>
      </Card>
      <UserControls profile={p} isSelf={as === "self"} isLastAdmin={false} t={t} />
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
