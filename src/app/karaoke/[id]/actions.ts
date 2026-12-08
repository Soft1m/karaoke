"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/session";
import { getKaraokeData } from "@/lib/data/karaoke";
import { finalizeTimings, parseLyrics, type LyricLine } from "@/lib/domain/lyrics";
import { getLrclibById, pickBest, searchLrclib, toCandidate, type LrclibCandidate } from "@/lib/lyrics/lrclib";
import { detectSourcePlatform, getYouTubeVideoId, normalizeTrackUrl } from "@/lib/domain/media";
import { searchYouTubeVideos } from "@/lib/youtube/search";
import { sortByDuration, type TrackVideo } from "@/lib/youtube/match";

type Ok<T> = { ok: true } & T;
type Fail = { ok: false; error: "forbidden" | "notFound" | "generic" };

async function authorize(performanceId: string) {
  const user = await getCurrentUser();
  if (!user) return null;
  const data = await getKaraokeData(performanceId, user);
  return data ? { user, data } : null;
}

function toPayload(lines: LyricLine[]) {
  return lines.map((l) => ({
    text: l.text,
    start_ms: l.startMs,
    end_ms: l.endMs,
    words: l.words.map((w) => ({ text: w.text, start_ms: w.startMs, end_ms: w.endMs })),
  }));
}

async function store(
  performanceId: string,
  lines: LyricLine[],
  source: { type: string; id?: string; title?: string; durationMs?: number | null },
  offsetMs = 0,
) {
  const supabase = await createClient();
  const synced = lines.length > 0 && lines.every((l) => l.startMs !== null);
  const { error } = await supabase.rpc("save_lyrics", {
    p_performance_id: performanceId,
    p_lines: toPayload(lines),
    p_offset_ms: offsetMs,
    p_status: synced ? "ready" : "draft",
    p_source_type: source.type,
  });
  if (error) return false;
  await supabase.rpc("set_lyrics_source", {
    p_performance_id: performanceId,
    p_source_type: source.type,
    p_external_id: source.id ?? "",
    p_source_title: source.title ?? "",
    p_source_duration_ms: source.durationMs ?? null,
  });
  // New timings → previous offset/tempo no longer apply
  await supabase.rpc("set_lyrics_timing", { p_performance_id: performanceId, p_offset_ms: offsetMs, p_rate: 1 });
  revalidatePath(`/karaoke/${performanceId}`);
  return true;
}

/** First visit: find the best synced lyrics on LRCLIB and save them. */
export async function autoImportLyrics(
  performanceId: string,
  durationSec?: number,
): Promise<Ok<{ lines: LyricLine[]; sourceTitle: string; sourceDurationMs: number }> | Fail> {
  const auth = await authorize(performanceId);
  if (!auth) return { ok: false, error: "forbidden" };
  const { song_title, artist } = auth.data.performance;
  const best = pickBest(await searchLrclib(song_title, artist), song_title, artist, durationSec);
  if (!best) return { ok: false, error: "notFound" };
  const lines = parseLyrics(best.syncedLyrics ?? best.plainLyrics ?? "");
  if (!lines.length) return { ok: false, error: "notFound" };
  const title = `${best.artistName} — ${best.trackName}`;
  const durationMs = Math.round(best.duration * 1000);
  const saved = await store(performanceId, lines, { type: "lrclib", id: String(best.id), title, durationMs });
  return saved ? { ok: true, lines, sourceTitle: title, sourceDurationMs: durationMs } : { ok: false, error: "generic" };
}

export async function searchLyricsCandidates(
  performanceId: string,
  query?: string,
): Promise<Ok<{ candidates: LrclibCandidate[] }> | Fail> {
  const auth = await authorize(performanceId);
  if (!auth) return { ok: false, error: "forbidden" };
  const { song_title, artist } = auth.data.performance;
  const q = query?.trim().slice(0, 120);
  const tracks = await searchLrclib(song_title, artist, q || undefined);
  const candidates = tracks
    .filter((t) => !t.instrumental)
    .map(toCandidate)
    .sort((a, b) => Number(b.synced) - Number(a.synced))
    .slice(0, 12);
  return { ok: true, candidates };
}

export async function importLyricsCandidate(
  performanceId: string,
  lrclibId: number,
): Promise<Ok<{ lines: LyricLine[]; sourceTitle: string; sourceDurationMs: number }> | Fail> {
  const auth = await authorize(performanceId);
  if (!auth) return { ok: false, error: "forbidden" };
  const t = await getLrclibById(lrclibId);
  if (!t) return { ok: false, error: "notFound" };
  const lines = parseLyrics(t.syncedLyrics ?? t.plainLyrics ?? "");
  if (!lines.length) return { ok: false, error: "notFound" };
  const title = `${t.artistName} — ${t.trackName}`;
  const durationMs = Math.round(t.duration * 1000);
  const saved = await store(performanceId, lines, { type: "lrclib", id: String(t.id), title, durationMs });
  return saved ? { ok: true, lines, sourceTitle: title, sourceDurationMs: durationMs } : { ok: false, error: "generic" };
}

/** Manual text / LRC from the editor (already timed by tap-sync or pasted as LRC). */
export async function saveManualLyrics(
  performanceId: string,
  lines: LyricLine[],
  offsetMs: number,
): Promise<{ ok: boolean }> {
  const auth = await authorize(performanceId);
  if (!auth) return { ok: false };
  const clean = finalizeTimings(
    lines
      .filter((l) => l.text.trim())
      .slice(0, 400)
      .map((l) => ({
        text: l.text.trim().slice(0, 300),
        startMs: l.startMs === null ? null : Math.max(0, Math.round(l.startMs)),
        endMs: null,
        words: [],
      })),
  );
  if (!clean.length) return { ok: false };
  const ok = await store(performanceId, clean, { type: auth.user.isAdmin ? "admin" : "participant", title: "" }, offsetMs);
  return { ok };
}

/** Swap the YouTube track from the karaoke screen (to find a version matching the lyrics). */
export async function changeTrackAction(
  performanceId: string,
  url: string,
): Promise<{ ok: true; videoId: string | null } | { ok: false; error: "invalidUrl" | "generic" }> {
  const normalized = normalizeTrackUrl(url);
  if (!normalized) return { ok: false, error: "invalidUrl" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_track_url", {
    p_performance_id: performanceId,
    p_track_url: normalized,
    p_source_platform: detectSourcePlatform(normalized),
  });
  if (error) return { ok: false, error: "generic" };
  revalidatePath(`/karaoke/${performanceId}`);
  revalidatePath("/", "layout");
  return { ok: true, videoId: getYouTubeVideoId(normalized) };
}

export async function setTimingAction(performanceId: string, offsetMs: number, rate: number): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_lyrics_timing", {
    p_performance_id: performanceId,
    p_offset_ms: Math.round(offsetMs),
    p_rate: Math.round(rate * 10000) / 10000,
  });
  return { ok: !error };
}

export async function setOffsetAction(performanceId: string, offsetMs: number): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_lyrics_offset", {
    p_performance_id: performanceId,
    p_offset_ms: Math.round(offsetMs),
  });
  return { ok: !error };
}

export async function setVideoHasLyricsAction(performanceId: string, value: boolean): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_video_has_lyrics", { p_performance_id: performanceId, p_value: value });
  revalidatePath(`/karaoke/${performanceId}`);
  return { ok: !error };
}

export async function deleteLyricsAction(performanceId: string): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_lyrics", { p_performance_id: performanceId });
  revalidatePath(`/karaoke/${performanceId}`);
  return { ok: !error };
}

export type TrackSearchResult =
  | { ok: true; videos: TrackVideo[]; targetMs: number | null }
  | { ok: false; error: "notConfigured" | "forbidden" | "generic" };

/**
 * mode "karaoke": karaoke videos with lyrics on screen.
 * mode "match":   tracks of the same length as the saved lyrics (same recording → timings match).
 */
export async function findTracksAction(performanceId: string, mode: "karaoke" | "match", query?: string): Promise<TrackSearchResult> {
  const auth = await authorize(performanceId);
  if (!auth) return { ok: false, error: "forbidden" };
  const { song_title, artist } = auth.data.performance;
  const base = query?.trim() || `${artist} ${song_title}`;
  const videos = await searchYouTubeVideos(mode === "karaoke" ? `${base} karaoke` : `${base} instrumental`);
  if (videos === null) return { ok: false, error: "notConfigured" };
  const targetMs = mode === "match" ? (auth.data.lyrics?.sourceDurationMs ?? null) : null;
  const sorted = mode === "karaoke" ? [...videos].sort((a, b) => Number(b.hasLyrics) - Number(a.hasLyrics)) : sortByDuration(videos, targetMs);
  return { ok: true, videos: sorted, targetMs };
}

/** Use a found video as the performance's track (and mark "video has lyrics" for karaoke videos). */
export async function chooseTrackAction(performanceId: string, url: string, hasLyrics: boolean): Promise<{ ok: boolean }> {
  const changed = await changeTrackAction(performanceId, url);
  if (!changed.ok) return { ok: false };
  const supabase = await createClient();
  await supabase.rpc("set_video_has_lyrics", { p_performance_id: performanceId, p_value: hasLyrics });
  revalidatePath(`/karaoke/${performanceId}`);
  return { ok: true };
}
