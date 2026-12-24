import "server-only";
import { looksLikeKaraoke, parseIsoDuration, type TrackVideo } from "./match";

/**
 * YouTube Data API v3 search (server-side; key in YOUTUBE_API_KEY).
 * The default quota allows ~100 searches/day, so results are cached for a week
 * in the Next.js data cache (identical queries don't spend quota again).
 */
const API = "https://www.googleapis.com/youtube/v3";
const WEEK = 60 * 60 * 24 * 7;

export function youtubeSearchConfigured(): boolean {
  return !!process.env.YOUTUBE_API_KEY;
}

type SearchResponse = { items?: { id?: { videoId?: string } }[] };
type VideosResponse = {
  items?: {
    id: string;
    snippet?: { title?: string; channelTitle?: string; thumbnails?: { medium?: { url?: string }; default?: { url?: string } } };
    contentDetails?: { duration?: string };
    status?: { embeddable?: boolean };
  }[];
};

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { next: { revalidate: WEEK }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function searchYouTubeVideos(query: string, max = 12): Promise<TrackVideo[] | null> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return null;
  const q = query.trim().slice(0, 120);
  if (!q) return [];
  const search = await getJson<SearchResponse>(
    `${API}/search?part=snippet&type=video&videoEmbeddable=true&safeSearch=moderate&maxResults=${max}&q=${encodeURIComponent(q)}&key=${key}`,
  );
  const ids = (search?.items ?? []).map((i) => i.id?.videoId).filter((v): v is string => !!v);
  if (!search) return null; // the API refused (quota, key, network): not the same as "nothing found"
  if (!ids.length) return [];
  const details = await getJson<VideosResponse>(
    `${API}/videos?part=snippet,contentDetails,status&id=${ids.join(",")}&key=${key}`,
  );
  if (!details) return null;
  return (details.items ?? [])
    .filter((v) => v.status?.embeddable !== false)
    .map((v) => {
      const title = v.snippet?.title ?? "";
      const channel = v.snippet?.channelTitle ?? "";
      return {
        videoId: v.id,
        url: `https://www.youtube.com/watch?v=${v.id}`,
        title,
        channel,
        durationMs: parseIsoDuration(v.contentDetails?.duration ?? ""),
        thumbnail: v.snippet?.thumbnails?.medium?.url ?? v.snippet?.thumbnails?.default?.url ?? null,
        hasLyrics: looksLikeKaraoke(title, channel),
      };
    })
    .filter((v) => v.durationMs > 30_000 && v.durationMs < 15 * 60_000);
}
