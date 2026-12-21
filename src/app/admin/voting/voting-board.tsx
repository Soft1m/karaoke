"use client";
import { Fragment, useState, useTransition } from "react";
import { Badge, Button, Card, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { AdminScoreRow } from "@/lib/data/admin-voting";
import { deleteVoteAction, finalizeAction, resetVotesAction, setVotingOpenAction, unfinalizeAction } from "./actions";

function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  variant = "secondary",
  disabled,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  return (
    <Button
      size="sm"
      variant={armed ? "danger" : variant}
      disabled={disabled}
      onBlur={() => setArmed(false)}
      onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}
    >
      {armed ? confirmLabel : label}
    </Button>
  );
}

export function VotingBoard({
  eventId,
  votingOpen,
  finalized,
  rows,
  t,
}: {
  eventId: string;
  votingOpen: boolean;
  finalized: boolean;
  rows: AdminScoreRow[];
  t: Dictionary;
}) {
  const v = t.adminVoting;
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean }>) =>
    start(async () => {
      const r = await fn().catch(() => ({ ok: false }));
      setError(!r.ok);
    });

  const ranked = rows.filter((r) => r.position !== null);
  const unrated = rows.filter((r) => r.position === null);
  // Ties are settled by hand (owner's rule), so make them impossible to miss.
  const tiedTotals = new Set(ranked.map((r) => r.total_points).filter((p, i, all) => all.indexOf(p) !== i));

  return (
    <div className="space-y-6">
      <Card glow={votingOpen} className="voting-status flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Badge tone={finalized ? "success" : votingOpen ? "accent" : "neutral"} className="text-sm">
            {votingOpen && <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />}
            {finalized ? v.statusFinal : votingOpen ? v.statusOpen : v.statusClosed}
          </Badge>
          {!finalized && <p className="text-sm text-muted">{v.finalizeHint}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {!finalized && (
            <Button
              variant={votingOpen ? "secondary" : "primary"}
              disabled={pending}
              onClick={() => run(() => setVotingOpenAction(eventId, !votingOpen))}
            >
              {votingOpen ? v.close : v.open}
            </Button>
          )}
          {finalized ? (
            <ConfirmButton label={v.unfinalize} confirmLabel={v.confirm} disabled={pending} onConfirm={() => run(() => unfinalizeAction(eventId))} />
          ) : (
            <ConfirmButton
              label={v.finalize}
              confirmLabel={v.confirm}
              variant="primary"
              disabled={pending}
              onConfirm={() => run(() => finalizeAction(eventId))}
            />
          )}
          {!finalized && (
            <ConfirmButton label={v.reset} confirmLabel={v.resetConfirm} variant="ghost" disabled={pending} onConfirm={() => run(() => resetVotesAction(eventId))} />
          )}
        </div>
      </Card>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {v.error}
        </p>
      )}

      {ranked.length === 0 ? (
        <Card className="text-muted">{v.noScores}</Card>
      ) : (
        <div className="lcd-panel overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[36rem] text-sm">
            <thead className="bg-surface-2 text-left text-xs uppercase tracking-wider text-muted">
              <tr>
                <th scope="col" className="w-12 px-3 py-2.5">
                  #
                </th>
                <th scope="col" className="px-3 py-2.5">
                  {t.leaderboard.performer}
                </th>
                <th scope="col" className="px-3 py-2.5 text-right">
                  {v.votes}
                </th>
                <th scope="col" className="px-3 py-2.5 text-right">
                  {v.total}
                </th>
                <th scope="col" className="px-3 py-2.5">
                  <span className="sr-only">{v.showVotes}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((r) => (
                <Fragment key={r.performance_id}>
                  <tr className={cn("border-t border-border bg-surface", r.position === 1 && "bg-accent/5")}>
                    <td className="px-3 py-2.5 font-mono text-lg font-bold tabular-nums">{r.position}</td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold">
                        {r.performer}
                        {r.participants.length > 0 && <span className="font-normal text-muted"> + {r.participants.join(", ")}</span>}
                      </p>
                      <p className="text-muted">
                        {r.song_title} — {r.artist}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{r.vote_count}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-base font-semibold tabular-nums text-accent">
                      {tiedTotals.has(r.total_points) && (
                        <Badge tone="warning" className="mr-2 align-middle font-sans">
                          {v.tie}
                        </Badge>
                      )}
                      {r.total_points}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-expanded={expanded === r.performance_id}
                        aria-controls={`votes-${r.performance_id}`}
                        onClick={() => setExpanded(expanded === r.performance_id ? null : r.performance_id)}
                      >
                        {expanded === r.performance_id ? v.hideVotes : v.showVotes}
                      </Button>
                    </td>
                  </tr>
                  {expanded === r.performance_id && (
                    <tr id={`votes-${r.performance_id}`} className="border-t border-border bg-bg/60">
                      <td colSpan={5} className="px-3 py-3">
                        <ul className="grid gap-2 sm:grid-cols-2">
                          {r.votes.map((vote) => (
                            <li key={vote.id} className="flex items-center gap-3 rounded-md border border-border px-3 py-2">
                              <span className="font-mono text-lg font-bold text-accent">{vote.rating}</span>
                              <span className="min-w-0 flex-1 truncate">{vote.voter ?? v.deletedUser}</span>
                              {!finalized && (
                                <ConfirmButton
                                  label={v.deleteVote}
                                  confirmLabel={v.confirm}
                                  variant="ghost"
                                  disabled={pending}
                                  onConfirm={() => run(() => deleteVoteAction(vote.id))}
                                />
                              )}
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {unrated.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">{v.unrated}</h2>
          <ul className="space-y-1 text-sm text-muted">
            {unrated.map((r) => (
              <li key={r.performance_id}>
                {r.performer} — {r.song_title}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
