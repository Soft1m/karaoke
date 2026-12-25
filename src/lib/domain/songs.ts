/** How many songs a member may enter in one event. The database enforces the same number. */
export const MAX_SONGS = 2;

type Row = { id: string; application_status: string; queue_status: string };

const sung = (r: Row) => r.queue_status === "performing" || r.queue_status === "completed";

/**
 * `songs`: the member's applications to show. `canAdd`: whether another one fits — a sung song keeps its place
 * even if it was cancelled afterwards.
 */
export function songSlots<T extends Row>(rows: T[]): { songs: T[]; canAdd: boolean } {
  return {
    songs: rows.filter((r) => r.application_status !== "cancelled"),
    canAdd: rows.filter((r) => r.application_status !== "cancelled" || sung(r)).length < MAX_SONGS,
  };
}

/** The application on screen: the one asked for, else the first; `undefined` = the empty form for a new one. */
export function pickSong<T extends Row>(songs: T[], asked: string | undefined, canAdd: boolean): T | undefined {
  if (asked === "new" && canAdd) return undefined;
  return songs.find((s) => s.id === asked) ?? songs[0];
}
