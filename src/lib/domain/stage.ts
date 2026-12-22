/**
 * Who is on air on the stage. Several performers can be connected at once (the current one and the next one), but the
 * host hears, sees and broadcasts exactly one.
 */
export type StagePerformer = { identity: string; performanceId: string | null };

/** The host's own choice. null = follow the queue. */
export type AirChoice = {
  /** Performer to keep on air; null = nobody (taken off air). */
  identity: string | null;
  /** The performance that was "performing" when the host chose. The choice ends when the queue moves on. */
  during: string | null;
  at: number;
} | null;

/** A choice left in the browser from another evening must not apply today. */
export const AIR_CHOICE_TTL_MS = 6 * 60 * 60 * 1000;

export function isAirChoiceActive(choice: AirChoice, performingId: string | null, now = Date.now()): choice is NonNullable<AirChoice> {
  return !!choice && choice.during === performingId && now - choice.at < AIR_CHOICE_TTL_MS;
}

/** Identity to put on air, or null for nobody. A chosen performer who drops out is not replaced by someone else. */
export function pickOnAir(live: StagePerformer[], choice: AirChoice, performingId: string | null, now = Date.now()): string | null {
  if (isAirChoiceActive(choice, performingId, now)) {
    return live.some((l) => l.identity === choice.identity) ? choice.identity : null;
  }
  if (!performingId) return null;
  return live.find((l) => l.performanceId === performingId)?.identity ?? null;
}
