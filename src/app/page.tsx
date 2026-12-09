import { getDictionary } from "@/lib/i18n/server";
import { getActiveEvent } from "@/lib/data/events";
import { getQueue } from "@/lib/data/queue";
import { getCurrentUser } from "@/lib/data/session";
import { getMyVotes, getPublicLeaderboard } from "@/lib/data/votes";
import { LeaderboardList } from "@/components/features/leaderboard-list";
import { Badge, ButtonLink, Card } from "@/components/ui";
import { QueueSections } from "@/components/features/queue-sections";
import { RealtimeRefresh } from "@/components/features/realtime-refresh";
import { YourTurnBanner } from "@/components/features/your-turn-banner";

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
  const dateFmt = new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", { dateStyle: "full", timeStyle: "short" });
  const registrationOpen = event?.status === "registration_open";
  const showQueue = event && (event.status === "live" || items.length > 0);

  return (
    <div className="space-y-10">
      {event && <RealtimeRefresh eventId={event.id} />}
      <YourTurnBanner items={items} userId={current?.id} t={t} />

      <section className="relative overflow-hidden rounded-lg border border-border bg-surface/70 px-6 py-10 sm:px-10 sm:py-14">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-accent-2/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-28 left-10 size-64 rounded-full bg-accent/15 blur-3xl" />
        <div className="relative max-w-2xl space-y-4">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-accent">{t.home.heroKicker}</p>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            {event ? event.name : <span className="text-gradient">{t.home.heroTitle}</span>}
          </h1>
          <p className="whitespace-pre-line text-lg text-muted">{event?.description ?? t.home.heroBody}</p>
          {event && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Badge tone={event.status === "live" ? "accent" : registrationOpen ? "success" : "neutral"}>
                {event.status === "live" && <span className="size-1.5 animate-pulse rounded-full bg-accent" />}
                {t.home.status[event.status]}
              </Badge>
              {event.starts_at && <span className="text-sm text-muted">{dateFmt.format(new Date(event.starts_at))}</span>}
            </div>
          )}
          <div className="flex flex-wrap gap-3 pt-4">
            {registrationOpen && (
              <ButtonLink href={current ? "/me/application" : "/login?next=%2Fme%2Fapplication"} size="lg">
                {current ? t.application.navLabel : t.application.loginToApply}
              </ButtonLink>
            )}
            {!registrationOpen && !current && (
              <ButtonLink href="/login" size="lg">
                {t.home.getStarted}
              </ButtonLink>
            )}
            <ButtonLink href="/queue" size="lg" variant="secondary">
              {t.home.viewQueue}
            </ButtonLink>
          </div>
        </div>
      </section>

      {event && ranking.length > 0 && (
        <section className="mx-auto max-w-3xl space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">
            {event.results_finalized_at ? t.leaderboard.final : t.leaderboard.top}
          </h2>
          <LeaderboardList rows={ranking.slice(0, 3)} t={t} final={!!event.results_finalized_at} />
          <div className="text-center">
            <ButtonLink href="/leaderboard" variant="ghost">
              {t.leaderboard.title} →
            </ButtonLink>
          </div>
        </section>
      )}

      {!event && (
        <Card className="text-center">
          <h2 className="text-lg font-semibold">{t.home.noEventTitle}</h2>
          <p className="mt-1 text-muted">{t.home.noEventBody}</p>
        </Card>
      )}

      {showQueue && (
        <div className="mx-auto max-w-3xl space-y-4">
          <QueueSections
            items={items}
            t={t}
            limit={5}
            showDone={votingOpen}
            currentUserId={current?.id}
            voting={event ? { open: votingOpen, min: event.rating_min, max: event.rating_max, myVotes, loggedIn: !!current } : undefined}
          />
          <div className="text-center">
            <ButtonLink href="/queue" variant="ghost">
              {t.queue.seeFull} →
            </ButtonLink>
          </div>
        </div>
      )}
    </div>
  );
}
