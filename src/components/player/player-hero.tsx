import type { Tables } from "@/lib/supabase/database.types";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { Locale } from "@/lib/i18n/config";
import { groupQueue, type QueueItem } from "@/lib/data/queue";
import { isRegistrationOpen } from "@/lib/domain/event";
import { ButtonLink, Icon, cn } from "@/components/ui";
import { LocalTime } from "@/components/ui/local-time";
import { Marquee } from "./marquee";
import { ghostOf } from "./lcd";

/** E directions: the home hero as the main player window (titlebar, LCD, readouts, deck). */
export function PlayerHero({
  locale,
  t,
  event,
  items,
  loggedIn,
  applied,
}: {
  locale: Locale;
  t: Dictionary;
  event: Tables<"events"> | null;
  items: QueueItem[];
  loggedIn: boolean;
  /** The member already has an application: offer to open it instead of signing up again. */
  applied: boolean;
}) {
  const g = groupQueue(items);
  const registrationOpen = !!event && isRegistrationOpen(event);
  const isLive = event?.status === "live";
  const queueIsPrimary = !registrationOpen && loggedIn;
  const p = g.performing;
  // The big LCD line wraps instead of clipping; long strings (a long name, the "nobody on stage" message)
  // also get a smaller size so they stay within two lines.
  const over = event?.status === "completed";
  const big = p ? p.owner_display_name : over ? t.home.eventOver : event ? t.queue.nobodyOnStage : t.home.heroTitle;
  const nextName = g.next ? g.next.owner_display_name : "—";

  return (
    <>
    <section className="player e-only" aria-labelledby="player-title">
      <header className="player-titlebar">
        <span aria-hidden className="grip" />
        <h1 id="player-title" className="player-title">
          {event ? event.name : t.home.heroTitle}
        </h1>
        <span aria-hidden className="grip" />
      </header>

      <div className="player-main">
        <div className="lcd-screen">
          <div className="lcd-status">
            {event && (
              <span className="lcd-state">
                <span aria-hidden className={isLive ? "lcd-glyph-play" : "lcd-glyph-stop"} />
                {t.home.status[event.status]}
              </span>
            )}
            {p && (
              <span className="lcd-pair">
                <Icon name="noteSolid" size={16} className="lcd-icon" />
                <span className="lcd-key">{t.player.track}</span>
                <span className="lcd-num tabular-nums" data-ghost={ghostOf(`${g.done.length + 1}/${items.length}`)}>
                  {g.done.length + 1}/{items.length}
                </span>
              </span>
            )}
            {event?.starts_at && (
              <span className="lcd-date">
                <Icon name="clockSolid" size={16} className="lcd-icon" />
                <LocalTime
                  iso={event.starts_at}
                  locale={locale}
                  options={{ day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }}
                  className="lcd-num tabular-nums"
                  ghost
                />
              </span>
            )}
          </div>
          <p className="lcd-big" data-len={lenClass(big, 12, 20)}>
            {big}
          </p>
          {p && <Marquee className="lcd-line">{`${p.song_title} — ${p.artist}`}</Marquee>}
        </div>

        <div className="player-side">
          <div className="readout">
            <span className="readout-key">{t.queue.upNext}</span>
            <span className="readout-value" data-len={lenClass(nextName, 7, 11)}>
              {nextName}
            </span>
          </div>
          <div className="readout">
            <span className="readout-key">{t.queue.waiting}</span>
            <span className="readout-value lcd-num tabular-nums" data-ghost={ghostOf(String(g.waiting.length))}>
              {g.waiting.length}
            </span>
          </div>
        </div>
      </div>

      <div className="player-deck">
        {/* One lit (primary) key, the rest are plain silver keys. */}
        <div className="player-keys flex flex-wrap gap-2">
          {(registrationOpen || applied) && (
            <ButtonLink href={loggedIn ? "/me/application" : "/login?next=%2Fme%2Fapplication"} size="lg" className="key-lit">
              <Icon name="micSolid" />
              {!loggedIn ? t.application.loginToApply : applied ? t.application.title : t.application.navLabel}
            </ButtonLink>
          )}
          {!registrationOpen && !loggedIn && (
            <ButtonLink href="/login" size="lg" className="key-lit">
              {t.home.getStarted}
            </ButtonLink>
          )}
          <ButtonLink
            href="/queue"
            size="lg"
            variant={queueIsPrimary ? "primary" : "secondary"}
            className={queueIsPrimary ? "key-lit" : "key-secondary"}
          >
            <Icon name="playSolid" />
            {t.home.viewQueue}
          </ButtonLink>
        </div>
      </div>
    </section>
    {/* Explanatory copy lives outside the device body: the event description, then how to take part */}
    <EventInfo t={t} description={event?.description ?? t.home.heroBody} hasEvent={!!event} registrationOpen={registrationOpen} loggedIn={loggedIn} inQueue={applied} />
    </>
  );
}

/** Size class for LCD text that must fit without clipping: s (short), m, l (long). */
function lenClass(text: string, short: number, medium: number): "s" | "m" | "l" {
  const n = [...text].length;
  return n <= short ? "s" : n <= medium ? "m" : "l";
}

/**
 * "About the event" (the description from the database) + a 3-step "how to take part" strip.
 * For a logged-in member the finished steps are ticked and the next one is marked; the strip is shown while
 * registration is open, or once the member's song is in the queue.
 */
function EventInfo({
  t,
  description,
  hasEvent,
  registrationOpen,
  loggedIn,
  inQueue,
}: {
  t: Dictionary;
  description: string;
  hasEvent: boolean;
  registrationOpen: boolean;
  loggedIn: boolean;
  inQueue: boolean;
}) {
  const h = t.home;
  const showSteps = hasEvent && (registrationOpen || inQueue);
  const done = [loggedIn, inQueue, false];
  const current = done.findIndex((d) => !d);
  const steps = [
    { title: h.step1, hint: h.step1Hint },
    { title: h.step2, hint: h.step2Hint },
    { title: h.step3, hint: h.step3Hint },
  ];
  return (
    <div className={cn("event-info e-only", showSteps && "has-steps")}>
      <section className="event-notes" aria-labelledby="event-notes-title">
        <h2 id="event-notes-title" className="event-notes-title">
          {hasEvent ? h.aboutTitle : h.heroKicker}
        </h2>
        <p className="event-notes-body">{description}</p>
      </section>
      {showSteps && (
        <section className="join-steps" aria-labelledby="join-steps-title">
          <h2 id="join-steps-title" className="event-notes-title">
            {h.stepsTitle}
          </h2>
          <ol className="join-list">
            {steps.map((s, i) => (
              <li key={i} className={cn("join-step", done[i] && "is-done", i === current && "is-current")} aria-current={i === current ? "step" : undefined}>
                <span aria-hidden className="join-num">
                  {done[i] ? <Icon name="check" size={18} /> : i + 1}
                </span>
                <span className="join-text">
                  <span className="join-title">
                    {s.title}
                    {done[i] && <span className="join-state"> · {h.stepDone}</span>}
                    {i === current && <span className="sr-only"> · {h.stepCurrent}</span>}
                  </span>
                  <span className="join-hint">{s.hint}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
