/** DESIGN PREVIEW SCAFFOLDING — home/event page with a live event. Remove before shipping. */
import { getDictionary } from "@/lib/i18n/server";
import { HomeView } from "@/components/features/home-view";
import { fakeEvent, fakeMyVotes, fakeQueue, ME } from "../_data";

export default async function HomePreview() {
  const { locale, t } = await getDictionary();
  return <HomeView locale={locale} t={t} event={fakeEvent} items={fakeQueue} myVotes={fakeMyVotes} ranking={[]} currentUserId={ME} />;
}
