import Link from "next/link";
import type { ReactNode } from "react";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import { groupQueue, type QueueItem } from "@/lib/data/queue";
import { LiveDot, cn } from "@/components/ui";

/**
 * E directions: the queue as a playlist editor window. Same data and actions as QueueSections:
 * numbered active rows (on stage, next, waiting), finished rows, and a strip of real links.
 */
export function PlaylistWindow({
  items,
  t,
  title,
  limit,
  showDone = true,
  currentUserId,
  links,
}: {
  items: QueueItem[];
  t: Dictionary;
  title: string;
  limit?: number;
  showDone?: boolean;
  currentUserId?: string;
  links: { href: string; label: string }[];
}) {
  const g = groupQueue(items);
  const waiting = limit ? g.waiting.slice(0, limit) : g.waiting;
  const active = [g.performing, g.next, ...waiting].filter((i): i is QueueItem => !!i);
  const mine = (i: QueueItem) =>
    !!currentUserId && (i.owner_user_id === currentUserId || i.participants.some((p) => p.user_id === currentUserId));

  const row = (item: QueueItem, n: number | null, meta: ReactNode) => (
    <li
      key={item.id}
      className={cn(
        "pl-row",
        item.queue_status === "performing" && "is-current",
        mine(item) && "is-selected",
        (item.queue_status === "completed" || item.queue_status === "skipped") && "is-done",
        item.queue_status === "skipped" && "is-skipped",
      )}
      aria-current={item.queue_status === "performing" ? "true" : undefined}
    >
      <div className="pl-line">
        <span className="pl-num tabular-nums">{item.queue_status === "performing" ? <span aria-hidden className="lcd-glyph-play" /> : n ? `${n}.` : ""}</span>
        <span className="pl-title">
          <span className="pl-name">
            {item.owner_user_id ? <Link href={`/u/${item.owner_user_id}`}>{item.owner_display_name}</Link> : item.owner_display_name}
            {item.participants.length > 0 && ` ${t.queue.with} ${item.participants.map((p) => p.display_name).join(", ")}`}
          </span>
          <span aria-hidden className="pl-sep">
            {" "}
            —{" "}
          </span>
          <span className="pl-song">
            {item.song_title}
            <span className="pl-artist"> — {item.artist}</span>
          </span>
        </span>
        <span className="pl-meta">{meta}</span>
      </div>
    </li>
  );

  const activeMeta = (item: QueueItem) =>
    item.queue_status === "performing" ? (
      // "On air" lamp: a pulsing dot + text, so the state never relies on colour alone.
      <span className="pl-onair">
        <LiveDot />
        {t.queueStatus.performing}
      </span>
    ) : item.queue_status === "next" ? (
      t.queueStatus.next
    ) : mine(item) ? (
      t.queue.you
    ) : null;

  return (
    <section className="pl-window e-only" aria-label={title}>
      <header className="player-titlebar">
        <span aria-hidden className="grip" />
        <h2 className="player-title">{title}</h2>
        <span aria-hidden className="grip" />
      </header>

      <div className="pl-body">
        {items.length === 0 ? (
          <p className="pl-empty">{t.queue.empty}</p>
        ) : (
          <>
            {!g.performing && <p className="pl-empty">{t.queue.nobodyOnStage}</p>}
            {/* The song on stage has no number: "1." is the next one, as in "Your position in the queue" (My application). */}
            <ol className="pl-list" aria-label={t.queue.waiting}>
              {active.map((item, i) => row(item, g.performing ? i : i + 1, activeMeta(item)))}
            </ol>
            {showDone && g.done.length > 0 && (
              <>
                <div className="pl-divider">
                  <span>{t.queue.done}</span>
                  <span className="tabular-nums">{g.done.length}</span>
                </div>
                <ul className="pl-list" aria-label={t.queue.done}>
                  {g.done.map((item) => row(item, null, t.queueStatus[item.queue_status]))}
                </ul>
              </>
            )}
          </>
        )}
      </div>

      <footer className="pl-strip">
        {links.length > 0 && (
          <nav className="flex flex-wrap gap-2" aria-label={title}>
            {links.map((l) => (
              <Link key={l.href} href={l.href} className="hw-btn">
                {l.label}
              </Link>
            ))}
          </nav>
        )}
        <span className="lcd-readout ml-auto tabular-nums">
          {format(t.player.total, { n: items.length })}
        </span>
      </footer>
    </section>
  );
}
