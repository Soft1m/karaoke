import Link from "next/link";
import type { Tables } from "@/lib/supabase/database.types";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format, type Locale } from "@/lib/i18n/config";
import { isRegistrationOpen } from "@/lib/domain/event";
import { groupQueue, type QueueItem } from "@/lib/data/queue";
import type { PublicLeaderboardRow } from "@/lib/data/votes";
import { LeaderboardList } from "@/components/features/leaderboard-list";
import { Avatar, ButtonLink, Card, Icon, LiveDot, SectionTitle, cn } from "@/components/ui";
import { LocalTime } from "@/components/ui/local-time";
import { QueueSections } from "@/components/features/queue-sections";
import { YourTurnBanner } from "@/components/features/your-turn-banner";
import { PlayerHero } from "@/components/player/player-hero";
import { PlaylistWindow } from "@/components/player/playlist-window";

/** Presentational home/event page. All data is fetched by the route (src/app/page.tsx). */
export function HomeView({
  locale,
  t,
  event,
  items,
  myVotes,
  ranking,
  currentUserId,
}: {
  locale: Locale;
  t: Dictionary;
  event: Tables<"events"> | null;
  items: QueueItem[];
  myVotes: Record<string, number>;
  ranking: PublicLeaderboardRow[];
  currentUserId?: string;
}) {
  const loggedIn = !!currentUserId;
  const votingOpen = !!event?.voting_open && !event?.results_finalized_at;
  const registrationOpen = !!event && isRegistrationOpen(event);
  const isLive = event?.status === "live";
  const showQueue = event && (isLive || items.length > 0);
  const g = groupQueue(items);
  // The hero carries the stage while the event is live (or someone is performing).
  const stageInHero = !!event && (isLive || !!g.performing);
  // "View queue" becomes the main action when there is nothing else to do.
  const queueIsPrimary = !registrationOpen && loggedIn;

  return (
    <div className="home-stack space-y-10 sm:space-y-12">
      <YourTurnBanner items={items} userId={currentUserId} t={t} />

      <PlayerHero locale={locale} t={t} event={event} items={items} loggedIn={loggedIn} currentUserId={currentUserId} />

      <section className={cn("hero not-e relative overflow-hidden rounded-lg border border-border bg-surface/70", stageInHero && "hero--live")}>
        <div aria-hidden className="hero-light pointer-events-none absolute inset-0" />
        <div className={cn("relative grid gap-8 px-5 py-8 sm:px-10 sm:py-12", stageInHero && "lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-center")}>
          <div className="min-w-0 space-y-5">
            {event ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                <span
                  className={cn(
                    "status-pill inline-flex items-center gap-2 rounded-full border px-3 py-1 font-semibold",
                    isLive ? "border-live/50 bg-live/10 text-live" : registrationOpen ? "border-success/40 bg-success/10 text-success" : "border-border bg-surface-2 text-muted",
                  )}
                >
                  {isLive && <LiveDot />}
                  {t.home.status[event.status]}
                </span>
                {event.starts_at && <LocalTime iso={event.starts_at} locale={locale} options={{ dateStyle: "full", timeStyle: "short" }} className="text-muted" />}
              </div>
            ) : (
              <p className="text-sm font-semibold text-accent">{t.home.heroKicker}</p>
            )}
            <h1 className="hero-title display-type text-balance text-4xl leading-[1.05] sm:text-6xl"><span className="hero-title-text">{event ? event.name : t.home.heroTitle}</span>
            </h1>
            <p className="max-w-xl whitespace-pre-line text-base text-muted sm:text-lg">{event?.description ?? t.home.heroBody}</p>
            <div className="flex flex-wrap gap-3 pt-1">
              {registrationOpen && (
                <ButtonLink href={loggedIn ? "/me/application" : "/login?next=%2Fme%2Fapplication"} size="lg">
                  {loggedIn ? t.application.navLabel : t.application.loginToApply}
                </ButtonLink>
              )}
              {!registrationOpen && !loggedIn && (
                <ButtonLink href="/login" size="lg">
                  {t.home.getStarted}
                </ButtonLink>
              )}
              <ButtonLink href="/queue" size="lg" variant={queueIsPrimary ? "primary" : "secondary"}>
                {t.home.viewQueue}
              </ButtonLink>
            </div>
          </div>

          {stageInHero && <OnStagePanel performing={g.performing} next={g.next} track={g.performing ? { n: g.done.length + 1, total: items.length } : null} t={t} />}
        </div>
      </section>

      {event && ranking.length > 0 && (
        <section className="mx-auto max-w-3xl space-y-3">
          <SectionTitle>{event.results_finalized_at ? t.leaderboard.final : t.leaderboard.top}</SectionTitle>
          <LeaderboardList rows={ranking.slice(0, 3)} t={t} final={!!event.results_finalized_at} />
          <div className="text-center">
            <ButtonLink href="/leaderboard" variant="ghost">
              {t.leaderboard.title}
            </ButtonLink>
          </div>
        </section>
      )}

      {!event && (
        <Card className="text-center">
          <h2 className="display-type text-lg">{t.home.noEventTitle}</h2>
          <p className="mt-1 text-muted">{t.home.noEventBody}</p>
        </Card>
      )}

      {showQueue && (
        <PlaylistWindow
          items={items}
          t={t}
          title={t.queue.title}
          limit={5}
          showDone={votingOpen}
          currentUserId={currentUserId}
          voting={event ? { open: votingOpen, min: event.rating_min, max: event.rating_max, myVotes, loggedIn } : undefined}
          loginNext="/"
          links={[
            { href: "/queue", label: t.queue.seeFull },
            ...(loggedIn
              ? [
                  { href: "/me/application", label: t.application.title },
                  { href: "/me/votes", label: t.myVotes.nav },
                ]
              : []),
          ]}
        />
      )}

      {showQueue && (
        <div className="not-e mx-auto max-w-3xl space-y-4">
          <QueueSections
            items={items}
            t={t}
            limit={5}
            showDone={votingOpen}
            showPerforming={!stageInHero}
            showNext={!stageInHero}
            currentUserId={currentUserId}
            voting={event ? { open: votingOpen, min: event.rating_min, max: event.rating_max, myVotes, loggedIn } : undefined}
            loginNext="/"
          />
          <div className="text-center">
            <ButtonLink href="/queue" variant="ghost">
              {t.queue.seeFull}
            </ButtonLink>
          </div>
        </div>
      )}
    </div>
  );
}

/** The "spotlight" in the hero: who is singing now and who is next. */
function OnStagePanel({ performing, next, track, t }: { performing: QueueItem | null; next: QueueItem | null; track: { n: number; total: number } | null; t: Dictionary }) {
  return (
    <div className="on-stage relative min-w-0 rounded-lg border border-border bg-bg/70 p-5 sm:p-6">
      <SectionTitle live={!!performing}>{t.queue.nowPerforming}</SectionTitle>
      {performing ? (
        <div className="lcd mt-4 flex items-center gap-4">
          <Avatar url={performing.avatar_url} name={performing.owner_display_name} size={56} />
          <div className="min-w-0 flex-1">
            <p className="on-stage-name lcd-name display-type break-words text-xl leading-tight sm:text-3xl">
              {performing.owner_user_id ? (
                <Link href={`/u/${performing.owner_user_id}`} className="hover:text-accent">
                  {performing.owner_display_name}
                </Link>
              ) : (
                performing.owner_display_name
              )}
            </p>
            <p className="lcd-song mt-1 text-base text-text/90">
              {performing.song_title} <span className="text-muted">— {performing.artist}</span>
            </p>
          </div>
          {track && (
            <span className="lcd-meta self-start font-lcd text-xs tabular-nums text-muted">
              <span className="sr-only">{format(t.queue.trackOf, track)}</span>
              <span aria-hidden>
                {track.n}/{track.total}
              </span>
            </span>
          )}
        </div>
      ) : (
        <p className="mt-4 text-muted">{t.queue.nobodyOnStage}</p>
      )}
      {next && (
        <p className="on-stage-next mt-5 flex min-w-0 items-center gap-2 border-t border-border pt-4 text-sm">
          <Icon name="next" className="text-muted" />
          <span className="shrink-0 font-semibold text-muted">{t.queue.upNext}</span>
          <span className="truncate">
            <span className="font-semibold">{next.owner_display_name}</span>
            <span className="text-muted">
              {" "}
              — {next.song_title}
            </span>
          </span>
        </p>
      )}
    </div>
  );
}
