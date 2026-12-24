"use client";
import { Fragment, useState } from "react";
import { Badge, Button, Card, cn } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";
import type { AdminScoreRow } from "@/lib/data/admin-voting";
import { ConfirmButton } from "../confirm-button";
import { DataTable, EmptyState, theadClass } from "../data-table";
import { useAdminAction } from "../use-admin-action";
import { deleteVoteAction, finalizeAction, resetVotesAction, setVotingOpenAction, unfinalizeAction } from "./actions";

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
  const { pending, error, done, run } = useAdminAction();
  const [expanded, setExpanded] = useState<string | null>(null);

  const ranked = rows.filter((r) => r.position !== null);
  const unrated = rows.filter((r) => r.position === null);
  // Owner's rule: equal totals share a place (rank() in the DB), and everyone sharing first place is a winner.
  const tiedTotals = new Set(ranked.map((r) => r.total_points).filter((p, i, all) => all.indexOf(p) !== i));
  const tied = ranked.filter((r) => tiedTotals.has(r.total_points)).length;
  const winners = ranked.filter((r) => r.position === 1);
  const winnerNames = winners.map((r) => r.performer).join(", ");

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
        <div className="flex flex-wrap gap-2 max-sm:flex-col">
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
            <ConfirmButton size="md" label={v.unfinalize} confirmLabel={v.confirm} disabled={pending} onConfirm={() => run(() => unfinalizeAction(eventId))} />
          ) : (
            <ConfirmButton
              size="md"
              label={v.finalize}
              confirmLabel={v.confirm}
              disabled={pending}
              onConfirm={() => run(() => finalizeAction(eventId))}
            />
          )}
          {!finalized && (
            <ConfirmButton size="md" label={v.reset} confirmLabel={v.resetConfirm} variant="ghost" disabled={pending} onConfirm={() => run(() => resetVotesAction(eventId))} />
          )}
        </div>
      </Card>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {v.error}
        </p>
      )}
      <p role="status" className="sr-only">
        {done ? t.common.saved : ""}
      </p>
      {winners.length > 0 && (
        <p className="text-sm">
          {finalized ? (
            <>
              <span className="font-semibold">{winners.length > 1 ? t.leaderboard.winners : t.leaderboard.winner}:</span> {winnerNames}
            </>
          ) : (
            <>
              {format(v.winnersNow, { names: winnerNames })}
              {winners.length > 1 && ` ${v.winnersNowShared}`}
            </>
          )}
        </p>
      )}
      {tied > 0 && <p className="text-sm text-muted">{format(v.tieNotice, { n: tied })}</p>}

      {ranked.length === 0 ? (
        <EmptyState title={v.noScores} />
      ) : (
        <DataTable>
          <caption className="sr-only">{v.title}</caption>
          <thead className={theadClass}>
            <tr>
              <th scope="col" className="w-10 px-3 py-2.5 font-semibold">
                #
              </th>
              <th scope="col" className="px-3 py-2.5 font-semibold">
                {t.leaderboard.performer}
              </th>
              <th scope="col" className="hidden px-3 py-2.5 text-right font-semibold sm:table-cell">
                {v.votes}
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold">
                {v.total}
              </th>
              <th scope="col" className="px-1 py-2.5 sm:px-3">
                <span className="sr-only">{v.showVotes}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((r) => {
              const open = expanded === r.performance_id;
              return (
                <Fragment key={r.performance_id}>
                  <tr className={cn("border-t border-border", r.position === 1 && "bg-accent/5")}>
                    <td className="px-3 py-2.5 font-mono text-lg font-bold tabular-nums">{r.position}</td>
                    <td className="px-3 py-2.5 [overflow-wrap:anywhere]">
                      <p className="font-semibold">
                        {r.performer}
                        {r.participants.length > 0 && <span className="font-normal text-muted"> + {r.participants.join(", ")}</span>}
                        {r.position === 1 && (
                          <Badge tone={finalized ? "success" : "accent"} className="ml-2 align-middle">
                            {t.leaderboard.winner}
                          </Badge>
                        )}
                      </p>
                      <p className="text-muted">
                        {r.song_title} — {r.artist}
                      </p>
                      {/* Phones: the vote count goes under the song instead of its own column */}
                      <p className="text-xs text-muted sm:hidden">
                        {v.votes}: {r.vote_count}
                      </p>
                    </td>
                    <td className="hidden px-3 py-2.5 text-right font-mono tabular-nums sm:table-cell">{r.vote_count}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-base font-semibold tabular-nums text-accent sm:whitespace-nowrap">
                      {tiedTotals.has(r.total_points) && (
                        <Badge className="align-middle font-sans sm:mr-2">
                          {v.tie}
                        </Badge>
                      )}{" "}
                      {r.total_points}
                    </td>
                    <td className="w-px px-1 py-2.5 text-right sm:px-3">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="max-sm:px-0"
                        aria-expanded={open}
                        aria-controls={open ? `votes-${r.performance_id}` : undefined}
                        onClick={() => setExpanded(open ? null : r.performance_id)}
                      >
                        <span className="whitespace-nowrap max-sm:sr-only">{open ? v.hideVotes : v.showVotes}</span>
                        <span className="sr-only">: {r.performer}</span>
                        <svg aria-hidden viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={cn("shrink-0 transition-transform", open && "rotate-180")}>
                          <path d="M6 9l6 6 6-6" />
                        </svg>
                      </Button>
                    </td>
                  </tr>
                  {open && (
                    <tr id={`votes-${r.performance_id}`} className="border-t border-border bg-bg/60">
                      <td colSpan={5} className="px-3 py-3">
                        <ul className="grid gap-2 sm:grid-cols-2">
                          {r.votes.map((vote) => (
                            <li key={vote.id} data-action-scope tabIndex={-1} className="flex items-center gap-3 rounded-md border border-border px-3 py-2">
                              <span className="w-6 text-right font-mono text-lg font-bold tabular-nums text-accent">{vote.rating}</span>
                              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{vote.voter ?? v.deletedUser}</span>
                              {!finalized && (
                                <ConfirmButton
                                  label={v.deleteVote}
                                  confirmLabel={v.confirm}
                                  variant="ghost"
                                  className="max-sm:h-auto max-sm:py-1.5"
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
              );
            })}
          </tbody>
        </DataTable>
      )}

      {unrated.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-muted">{v.unrated}</h2>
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
