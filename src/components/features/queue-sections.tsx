import type { ReactNode } from "react";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { groupQueue, type QueueItem } from "@/lib/data/queue";
import { QueueCard } from "./queue-card";
import { VoteControl } from "./vote-control";

export type VotingContext = {
  open: boolean;
  min: number;
  max: number;
  myVotes: Record<string, number>;
  loggedIn: boolean;
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">{title}</h2>
      {children}
    </section>
  );
}

/** Now performing / Up next / Waiting / Finished. `limit` caps the waiting list (home preview). */
export function QueueSections({
  items,
  t,
  limit,
  showDone = true,
  currentUserId,
  voting,
}: {
  items: QueueItem[];
  t: Dictionary;
  limit?: number;
  showDone?: boolean;
  currentUserId?: string;
  voting?: VotingContext;
}) {
  const g = groupQueue(items);
  const waiting = limit ? g.waiting.slice(0, limit) : g.waiting;
  const mine = (i: QueueItem) =>
    !!currentUserId && (i.owner_user_id === currentUserId || i.participants.some((p) => p.user_id === currentUserId));

  const voteFooter = (item: QueueItem) => {
    if (!voting?.open) return undefined;
    if (mine(item)) return <span className="text-sm text-muted">{t.voting.ownPerformance}</span>;
    if (!voting.loggedIn)
      return (
        <a href="/login?next=%2Fqueue" className="text-sm text-accent hover:underline">
          {t.voting.loginToVote} →
        </a>
      );
    return <VoteControl performanceId={item.id} current={voting.myVotes[item.id] ?? null} min={voting.min} max={voting.max} t={t.voting} />;
  };

  if (items.length === 0) return <p className="rounded-lg border border-border bg-surface/80 p-6 text-center text-muted">{t.queue.empty}</p>;

  return (
    <div className="space-y-8">
      <Section title={t.queue.nowPerforming}>
        {g.performing ? (
          <QueueCard item={g.performing} t={t} variant="hero" highlightMine={mine(g.performing)} />
        ) : (
          <p className="rounded-lg border border-dashed border-border p-5 text-center text-muted">{t.queue.nobodyOnStage}</p>
        )}
      </Section>

      {g.next && (
        <Section title={t.queue.upNext}>
          <QueueCard item={g.next} t={t} highlightMine={mine(g.next)} />
        </Section>
      )}

      {waiting.length > 0 && (
        <Section title={`${t.queue.waiting} · ${g.waiting.length}`}>
          <ol className="space-y-2">
            {waiting.map((item, i) => (
              <li key={item.id}>
                <QueueCard item={item} position={i + 1} t={t} highlightMine={mine(item)} />
              </li>
            ))}
          </ol>
        </Section>
      )}

      {showDone && g.done.length > 0 && (
        <Section title={`${t.queue.done} · ${g.done.length}`}>
          {voting?.open && <p className="text-sm text-accent">{t.voting.votingOpen}</p>}
          <ul className="space-y-2">
            {g.done.map((item) => (
              <li key={item.id}>
                <QueueCard item={item} t={t} variant="compact" footer={item.queue_status === "completed" ? voteFooter(item) : undefined} />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
