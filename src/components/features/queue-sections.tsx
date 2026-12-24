import type { ReactNode } from "react";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { groupQueue, type QueueItem } from "@/lib/data/queue";
import { SectionTitle } from "@/components/ui";
import { format } from "@/lib/i18n/config";
import { QueueCard } from "./queue-card";

function Section({ title, count, live, children }: { title: string; count?: number; live?: boolean; children: ReactNode }) {
  return (
    <section className="queue-section space-y-3">
      <SectionTitle count={count} live={live}>
        {title}
      </SectionTitle>
      {children}
    </section>
  );
}

/**
 * Now performing / Up next / Waiting / Finished. `limit` caps the waiting list (home preview).
 * `showPerforming` / `showNext` let a page that already shows the stage (home hero) skip those blocks.
 */
export function QueueSections({
  items,
  t,
  limit,
  showDone = true,
  showPerforming = true,
  showNext = true,
  currentUserId,
}: {
  items: QueueItem[];
  t: Dictionary;
  limit?: number;
  showDone?: boolean;
  showPerforming?: boolean;
  showNext?: boolean;
  currentUserId?: string;
}) {
  const g = groupQueue(items);
  const waiting = limit ? g.waiting.slice(0, limit) : g.waiting;
  const mine = (i: QueueItem) =>
    !!currentUserId && (i.owner_user_id === currentUserId || i.participants.some((p) => p.user_id === currentUserId));

  if (items.length === 0)
    return <p className="empty-state rounded-lg border border-dashed border-border-strong p-8 text-center text-muted">{t.queue.empty}</p>;

  return (
    <div className="space-y-8">
      {showPerforming && (
        <Section title={t.queue.nowPerforming} live={!!g.performing}>
          {g.performing ? (
            <QueueCard
              item={g.performing}
              t={t}
              variant="hero"
              highlightMine={mine(g.performing)}
              meta={
                <>
                  <span className="sr-only">{format(t.queue.trackOf, { n: g.done.length + 1, total: items.length })}</span>
                  <span aria-hidden>
                    {g.done.length + 1}/{items.length}
                  </span>
                </>
              }
            />
          ) : (
            <p className="empty-state rounded-lg border border-dashed border-border-strong p-5 text-center text-muted">{t.queue.nobodyOnStage}</p>
          )}
        </Section>
      )}

      {showNext && g.next && (
        <Section title={t.queue.upNext}>
          <QueueCard item={g.next} t={t} highlightMine={mine(g.next)} />
        </Section>
      )}

      {waiting.length > 0 && (
        <Section title={t.queue.waiting} count={g.waiting.length}>
          <ol className="queue-list divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface/90 shadow-[var(--shadow-card)]">
            {waiting.map((item, i) => (
              <li key={item.id}>
                <QueueCard item={item} position={i + 1} t={t} variant="row" highlightMine={mine(item)} />
              </li>
            ))}
          </ol>
        </Section>
      )}

      {showDone && g.done.length > 0 && (
        <Section title={t.queue.done} count={g.done.length}>
          <ul className="queue-list divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface/90 shadow-[var(--shadow-card)]">
            {g.done.map((item) => (
              <li key={item.id}>
                <QueueCard item={item} t={t} variant="row" />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
