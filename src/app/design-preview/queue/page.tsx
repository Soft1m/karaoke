/** DESIGN PREVIEW SCAFFOLDING — mirrors src/app/queue/page.tsx with fake data. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { QueueSections } from "@/components/features/queue-sections";
import { YourTurnBanner } from "@/components/features/your-turn-banner";
import { PlaylistWindow } from "@/components/player/playlist-window";
import { fakeEvent, fakeMyVotes, fakeQueue, ME } from "../_data";

export default async function QueuePreview({ searchParams }: { searchParams: Promise<{ turn?: string }> }) {
  const { t } = await getDictionary();
  const { turn } = await searchParams;
  // ?turn=1 → the viewer is the "next" performer, so the your-turn banner shows
  const userId = turn ? fakeQueue[1].owner_user_id! : ME;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.queue.title}>
        <span className="text-sm text-muted">{fakeEvent.name}</span>
      </PageHeader>
      <div className="mb-6">
        <YourTurnBanner items={fakeQueue} userId={userId} t={t} />
      </div>
      <div className="not-e">
        <QueueSections
          items={fakeQueue}
          t={t}
          currentUserId={userId}
          voting={{ open: true, min: fakeEvent.rating_min, max: fakeEvent.rating_max, myVotes: fakeMyVotes, loggedIn: true }}
        />
      </div>
      <PlaylistWindow
        items={fakeQueue}
        t={t}
        title={fakeEvent.name}
        currentUserId={userId}
        voting={{ open: true, min: fakeEvent.rating_min, max: fakeEvent.rating_max, myVotes: fakeMyVotes, loggedIn: true }}
        links={[{ href: "/me/application", label: t.application.title }, { href: "/me/votes", label: t.myVotes.nav }]}
      />
    </div>
  );
}
