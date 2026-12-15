import type { Tables } from "@/lib/supabase/database.types";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { Locale } from "@/lib/i18n/config";
import { groupQueue, type QueueItem } from "@/lib/data/queue";
import { ButtonLink, Icon } from "@/components/ui";
import { Marquee } from "./marquee";
import { ghostOf } from "./lcd";

/** E directions: the home hero as the main player window (titlebar, LCD, readouts, deck). */
export function PlayerHero({
  locale,
  t,
  event,
  items,
  loggedIn,
}: {
  locale: Locale;
  t: Dictionary;
  event: Tables<"events"> | null;
  items: QueueItem[];
  loggedIn: boolean;
}) {
  const g = groupQueue(items);
  const registrationOpen = event?.status === "registration_open";
  const isLive = event?.status === "live";
  const queueIsPrimary = !registrationOpen && loggedIn;
  const date = event?.starts_at
    ? new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(
        new Date(event.starts_at),
      )
    : null;
  const p = g.performing;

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
            {date && (
              <span className="lcd-date">
                <Icon name="clockSolid" size={16} className="lcd-icon" />
                <span className="lcd-num tabular-nums" data-ghost={ghostOf(date)}>
                  {date}
                </span>
              </span>
            )}
          </div>
          <p className="lcd-big">{p ? p.owner_display_name : event ? t.queue.nobodyOnStage : t.home.heroTitle}</p>
          {p && <Marquee className="lcd-line">{`${p.song_title} — ${p.artist}`}</Marquee>}
        </div>

        <div className="player-side">
          <div className="readout">
            <span className="readout-key">{t.queue.upNext}</span>
            <span className="readout-value">{g.next ? g.next.owner_display_name : "—"}</span>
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
        <div className="flex flex-wrap gap-2">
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
            <Icon name="playSolid" />
            {t.home.viewQueue}
          </ButtonLink>
        </div>
      </div>
    </section>
    {/* Explanatory copy lives outside the device body */}
    <p className="player-desc e-only">{event?.description ?? t.home.heroBody}</p>
    </>
  );
}
