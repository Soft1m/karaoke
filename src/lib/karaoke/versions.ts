import "server-only";
import { searchLrclib, toCandidate, type LrclibCandidate } from "@/lib/lyrics/lrclib";
import { searchYouTubeVideos, youtubeSearchConfigured } from "@/lib/youtube/search";
import { pickOriginals, type TrackVideo } from "@/lib/youtube/match";

export type SongVersions = {
  /** Synced lyrics the "with singer" version is paired with (null if none found). */
  lyrics: LrclibCandidate | null;
  /** Official audio of that exact release (same length → lyrics match). */
  originals: TrackVideo[];
  /** Karaoke videos (minus), lyrics usually on screen. */
  karaoke: TrackVideo[];
  youtube: boolean;
  /** YouTube is configured but did not answer (usually the daily quota). */
  youtubeFailed: boolean;
};

/**
 * One lookup = 1 LRCLIB search + up to 2 YouTube searches (cached for a week).
 * Tries every synced LRCLIB release against the same YouTube results and keeps
 * the first one that has a same-length original — that pair is guaranteed to match.
 */
export async function findSongVersions(artist: string, title: string): Promise<SongVersions> {
  const a = artist.trim().slice(0, 100);
  const t = title.trim().slice(0, 150);
  const youtube = youtubeSearchConfigured();

  const [lrclib, officialSearch, karaokeSearch] = await Promise.all([
    searchLrclib(t, a),
    youtube ? searchYouTubeVideos(`${a} ${t} official audio`, 15) : Promise.resolve(null),
    youtube ? searchYouTubeVideos(`${a} ${t} karaoke`, 10) : Promise.resolve(null),
  ]);

  const synced = lrclib.filter((x) => x.syncedLyrics && !x.instrumental);
  let lyrics: LrclibCandidate | null = null;
  let originals: TrackVideo[] = [];
  for (const candidate of synced.slice(0, 15)) {
    const matched = pickOriginals(officialSearch ?? [], Math.round(candidate.duration * 1000));
    if (matched.length) {
      lyrics = toCandidate(candidate);
      originals = matched.slice(0, 5);
      break;
    }
  }
  if (!lyrics && synced[0]) lyrics = toCandidate(synced[0]);

  const karaoke = (karaokeSearch ?? []).filter((v) => v.hasLyrics).slice(0, 8);
  const youtubeFailed = youtube && (officialSearch === null || karaokeSearch === null);
  return { lyrics, originals, karaoke, youtube, youtubeFailed };
}
