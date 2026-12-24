/** The two fields of a performance that decide whether its singer may broadcast. */
export type LiveStatus = { application_status: string; queue_status: string };

/**
 * Only the approved performer who is next or on stage may go live: anyone else would be heard in the Discord
 * broadcast during another person's turn. Owner's decision: no sound check for those still waiting.
 */
export function canGoLive(p: LiveStatus): boolean {
  return p.application_status === "approved" && (p.queue_status === "next" || p.queue_status === "performing");
}

/** The turn is over (sung or skipped), as opposed to not reached yet. */
export const isPerformanceOver = (p: LiveStatus) => p.queue_status === "completed" || p.queue_status === "skipped";
