import { getDictionary } from "@/lib/i18n/server";
import { getActiveEvent } from "@/lib/data/events";
import { getQueue } from "@/lib/data/queue";
import { getCurrentUser } from "@/lib/data/session";
import { hasApplication } from "@/lib/data/application";
import { HomeView } from "@/components/features/home-view";
import { RealtimeRefresh } from "@/components/features/realtime-refresh";

export default async function HomePage() {
  const [{ locale, t }, event, current] = await Promise.all([getDictionary(), getActiveEvent(), getCurrentUser()]);
  const [items, applied] = event
    ? await Promise.all([getQueue(event.id), current ? hasApplication(event.id, current.id) : false])
    : [[], false];

  return (
    <>
      {event && <RealtimeRefresh eventId={event.id} />}
      <HomeView locale={locale} t={t} event={event} items={items} applied={applied} currentUserId={current?.id} />
    </>
  );
}
