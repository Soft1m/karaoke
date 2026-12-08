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
