import Link from "next/link";
import type { ReactNode } from "react";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { groupQueue, type QueueItem } from "@/lib/data/queue";
import { SectionTitle } from "@/components/ui";
import { format } from "@/lib/i18n/config";
import { QueueCard } from "./queue-card";
import { VoteControl } from "./vote-control";

export type VotingContext = {
  open: boolean;
  min: number;
  max: number;
  myVotes: Record<string, number>;
  loggedIn: boolean;
};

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
  voting,
  loginNext = "/queue",
}: {
  items: QueueItem[];
  t: Dictionary;
  limit?: number;
  showDone?: boolean;
  showPerforming?: boolean;
  showNext?: boolean;
  currentUserId?: string;
  voting?: VotingContext;
  /** Where "Log in to rate" returns to. */
  loginNext?: string;
}) {
  const g = groupQueue(items);
  const waiting = limit ? g.waiting.slice(0, limit) : g.waiting;
  const mine = (i: QueueItem) =>
    !!currentUserId && (i.owner_user_id === currentUserId || i.participants.some((p) => p.user_id === currentUserId));

  const voteFooter = (item: QueueItem) => {
    if (!voting?.open) return undefined;
    if (mine(item)) return <span className="text-sm text-muted">{t.voting.ownPerformance}</span>;
    // Guests get one banner above the list instead of a link on every row.
    if (!voting.loggedIn) return undefined;
    return <VoteControl performanceId={item.id} current={voting.myVotes[item.id] ?? null} min={voting.min} max={voting.max} t={t.voting} />;
  };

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
          {voting?.open &&
            (voting.loggedIn ? (
              <p className="voting-note text-sm font-medium text-accent">{t.voting.votingOpen}</p>
            ) : (
              <p className="voting-note rounded-lg border border-accent/40 bg-accent/10 p-3 text-sm font-medium">
                {t.voting.guestNote}{" "}
                <Link href={`/login?next=${encodeURIComponent(loginNext)}`} className="font-semibold text-accent underline underline-offset-2">
                  {t.voting.loginToVote}
                </Link>
              </p>
            ))}
          <ul className="queue-list divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface/90 shadow-[var(--shadow-card)]">
            {g.done.map((item) => (
              <li key={item.id}>
                <QueueCard item={item} t={t} variant="row" footer={item.queue_status === "completed" ? voteFooter(item) : undefined} />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
