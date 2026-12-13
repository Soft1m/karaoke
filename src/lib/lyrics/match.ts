/** Pure LRCLIB result types and matching (no I/O, unit-tested). */

export type LrclibTrack = {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string | null;
  duration: number; // seconds
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
};

export type LrclibCandidate = {
  id: number;
  title: string;
  artist: string;
  album: string | null;
  durationSec: number;
  synced: boolean;
  instrumental: boolean;
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\(.*?\)|\[.*?\]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Best match: synced lyrics first, then closest duration to the video (if known),
 * then exact title/artist match.
 */
export function pickBest(tracks: LrclibTrack[], title: string, artist: string, durationSec?: number): LrclibTrack | null {
  const usable = tracks.filter((t) => !t.instrumental && (t.syncedLyrics || t.plainLyrics));
  if (!usable.length) return null;
  const nt = norm(title);
  const na = norm(artist);
  const score = (t: LrclibTrack) => {
    let s = 0;
    if (t.syncedLyrics) s += 1000;
    if (norm(t.trackName) === nt) s += 100;
    else if (norm(t.trackName).includes(nt) || nt.includes(norm(t.trackName))) s += 40;
    if (norm(t.artistName) === na) s += 80;
    else if (norm(t.artistName).includes(na) || na.includes(norm(t.artistName))) s += 30;
    if (durationSec) s -= Math.min(200, Math.abs(t.duration - durationSec) * 4);
    return s;
  };
  return [...usable].sort((a, b) => score(b) - score(a))[0];
}

export function toCandidate(t: LrclibTrack): LrclibCandidate {
  return {
    id: t.id,
    title: t.trackName,
    artist: t.artistName,
    album: t.albumName,
    durationSec: Math.round(t.duration),
    synced: !!t.syncedLyrics,
    instrumental: t.instrumental,
  };
}
