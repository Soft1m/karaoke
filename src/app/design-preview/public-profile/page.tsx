/** DESIGN PREVIEW SCAFFOLDING — fake data, real components. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { Avatar, Card, CardTitle } from "@/components/ui";
import { fakeEvent, fakeProfile, fakeQueue } from "../_data";

export default async function PublicProfilePreview() {
  const { t } = await getDictionary();
  const p = fakeProfile;
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
        <Avatar url={p.avatar_url} name={p.display_name} size={88} />
        <div className="min-w-0 space-y-1">
          <h1 className="truncate text-2xl font-bold">{p.display_name}</h1>
          <dl className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-muted sm:justify-start">
            <div>
              <dt className="inline">Discord: </dt>
              <dd className="inline text-text">{p.discord_nickname}</dd>
            </div>
            <div>
              <dt className="inline">{t.publicProfile.contact}: </dt>
              <dd className="inline text-text">t.me/lisova</dd>
            </div>
          </dl>
        </div>
      </Card>
      <Card>
        <CardTitle>{t.publicProfile.history}</CardTitle>
        <ul className="mt-3 divide-y divide-border">
          {fakeQueue.slice(3, 6).map((h) => (
            <li key={h.id} className="py-3">
              <p className="font-medium">
                {h.song_title} <span className="text-muted">— {h.artist}</span>
              </p>
              <p className="text-sm text-muted">{fakeEvent.name}</p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
