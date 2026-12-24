import { getDictionary } from "@/lib/i18n/server";
import { getActiveEvent } from "@/lib/data/events";
import { getQueue } from "@/lib/data/queue";
import { getCurrentUser } from "@/lib/data/session";
import { getMyVotes, getPublicLeaderboard } from "@/lib/data/votes";
import { HomeView } from "@/components/features/home-view";
import { RealtimeRefresh } from "@/components/features/realtime-refresh";

export default async function HomePage() {
  const [{ locale, t }, event, current] = await Promise.all([getDictionary(), getActiveEvent(), getCurrentUser()]);
  const votingOpen = !!event?.voting_open && !event?.results_finalized_at;
  const [items, myVotes, ranking] = event
    ? await Promise.all([
        getQueue(event.id),
        current && votingOpen ? getMyVotes(event.id, current.id) : Promise.resolve({} as Record<string, number>),
        current?.isAdmin ? getPublicLeaderboard(event.id) : Promise.resolve([]),
      ])
    : [[], {} as Record<string, number>, []];

  return (
    <>
      {event && <RealtimeRefresh eventId={event.id} />}
      <HomeView locale={locale} t={t} event={event} items={items} myVotes={myVotes} ranking={ranking} currentUserId={current?.id} />
    </>
  );
}
