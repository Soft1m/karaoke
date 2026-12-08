/** Pure helpers for YouTube search results (no I/O, unit-tested). */

export type TrackVideo = {
  videoId: string;
  url: string;
  title: string;
  channel: string;
  durationMs: number;
  thumbnail: string | null;
  /** The video itself shows lyrics (karaoke channels / "karaoke" / "with lyrics" titles). */
  hasLyrics: boolean;
};

/** "PT3M20S" / "PT1H2M3S" / "PT45S" → ms (0 if unparseable). */
export function parseIsoDuration(iso: string): number {
  const m = iso.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/);
  if (!m) return 0;
  const [, d, h, min, s] = m;
  return Math.round(((Number(d ?? 0) * 24 + Number(h ?? 0)) * 3600 + Number(min ?? 0) * 60 + Number(s ?? 0)) * 1000);
}

const KARAOKE_CHANNELS = /sing ?king|karafun|karaoke version|musisi karaoke|cc karaoke|zzang karaoke|stingray karaoke|bandai ?karaoke|karaoke hits|sing2piano|singkaraoke|lugn/i;

export function looksLikeKaraoke(title: string, channel: string): boolean {
  if (KARAOKE_CHANNELS.test(channel)) return true;
  if (/karaoke|караоке/i.test(title)) return true;
  return /instrumental.*lyrics|lyrics.*instrumental|минус.*текст|мінус.*текст/i.test(title);
}

/** Sort videos so that the ones matching the target length (the lyrics' recording) come first. */
export function sortByDuration<T extends { durationMs: number }>(videos: T[], targetMs: number | null | undefined): T[] {
  if (!targetMs) return videos;
  return [...videos].sort((a, b) => Math.abs(a.durationMs - targetMs) - Math.abs(b.durationMs - targetMs));
}

/** Max length difference for "the same release" (lyrics apps use ±2 s). */
export const SAME_RELEASE_TOLERANCE_MS = 2500;

const NOT_ORIGINAL = /karaoke|караоке|cover|кавер|live|концерт|remix|ремікс|sped ?up|slowed|nightcore|instrumental|мінус|минус|8d|reverb|acoustic|tutorial|lesson|reaction/i;

/**
 * Original-recording candidates for synced lyrics of length `targetMs`:
 * same length (±2.5 s), not a cover/live/karaoke, preferring auto-generated
 * "Artist - Topic" uploads and "Official Audio".
 */
export function pickOriginals<T extends TrackVideo>(videos: T[], targetMs: number): T[] {
  const score = (v: T) =>
    (/ - topic$/i.test(v.channel) ? 3 : 0) +
    (/official audio|audio oficial/i.test(v.title) ? 2 : 0) +
    (/vevo|official/i.test(v.channel + " " + v.title) ? 1 : 0) -
    Math.abs(v.durationMs - targetMs) / 1000;
  return videos
    .filter((v) => Math.abs(v.durationMs - targetMs) <= SAME_RELEASE_TOLERANCE_MS)
    .filter((v) => !NOT_ORIGINAL.test(v.title))
    .sort((a, b) => score(b) - score(a));
}
