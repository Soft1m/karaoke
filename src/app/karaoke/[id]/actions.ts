"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/data/session";
import { getKaraokeData } from "@/lib/data/karaoke";
import { finalizeTimings, type LyricLine } from "@/lib/domain/lyrics";
import { searchLrclib, toCandidate, type LrclibCandidate } from "@/lib/lyrics/lrclib";
import { getYouTubeVideoId, normalizeTrackUrl } from "@/lib/domain/media";
import { importLrclib, saveLyrics } from "@/lib/karaoke/lyrics-store";
import { applyVersion, type VersionChoice } from "@/lib/karaoke/apply";

type Fail = { ok: false; error: "forbidden" | "notFound" | "generic" };

async function authorize(performanceId: string) {
  const user = await getCurrentUser();
  if (!user) return null;
  const data = await getKaraokeData(performanceId, user);
  return data ? { user, data } : null;
}

/** Other synced releases of this song on LRCLIB (for "wrong lyrics?"). */
export async function searchLyricsCandidates(
  performanceId: string,
  query?: string,
): Promise<{ ok: true; candidates: LrclibCandidate[] } | Fail> {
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
): Promise<{ ok: true; lines: LyricLine[]; sourceTitle: string; sourceDurationMs: number } | Fail> {
  const auth = await authorize(performanceId);
  if (!auth) return { ok: false, error: "forbidden" };
  const supabase = await createClient();
  const r = await importLrclib(supabase, performanceId, lrclibId);
  revalidatePath(`/karaoke/${performanceId}`);
  return r ? { ok: true, ...r } : { ok: false, error: "notFound" };
}

/** Timings edited inline (or pasted) — exact for the current track, so offset/tempo reset. */
export async function saveManualLyrics(performanceId: string, lines: LyricLine[]): Promise<{ ok: boolean }> {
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
        words: (Array.isArray(l.words) ? l.words : [])
          .filter((w) => w.text.trim() && Number.isFinite(w.startMs))
          .slice(0, 60)
          .map((w) => ({
            text: w.text.slice(0, 100),
            startMs: Math.max(0, Math.round(w.startMs)),
            endMs: w.endMs === null || !Number.isFinite(w.endMs) ? null : Math.max(0, Math.round(w.endMs)),
          })),
      })),
  );
  if (!clean.length) return { ok: false };
  const supabase = await createClient();
  const ok = await saveLyrics(supabase, performanceId, clean, {
    type: auth.user.isAdmin ? "admin" : "participant",
    title: auth.data.lyrics?.sourceTitle ?? "",
    durationMs: auth.data.lyrics?.sourceDurationMs ?? null,
  });
  revalidatePath(`/karaoke/${performanceId}`);
  return { ok };
}

/** Applies a song version picked in the SongPicker (karaoke screen). */
export async function applySongVersionAction(performanceId: string, choice: VersionChoice): Promise<{ ok: boolean }> {
  const auth = await authorize(performanceId);
  if (!auth) return { ok: false };
  const supabase = await createClient();
  const ok = await applyVersion(supabase, performanceId, choice);
  revalidatePath(`/karaoke/${performanceId}`);
  revalidatePath("/", "layout");
  return { ok };
}

/** Paste any link as the minus track. */
export async function changeTrackAction(
  performanceId: string,
  url: string,
  hasLyrics: boolean,
): Promise<{ ok: true; videoId: string | null } | { ok: false; error: "invalidUrl" | "generic" }> {
  const normalized = normalizeTrackUrl(url);
  if (!normalized) return { ok: false, error: "invalidUrl" };
  const supabase = await createClient();
  const ok = await applyVersion(supabase, performanceId, { minusUrl: normalized, minusHasLyrics: hasLyrics });
  revalidatePath(`/karaoke/${performanceId}`);
  return ok ? { ok: true, videoId: getYouTubeVideoId(normalized) } : { ok: false, error: "generic" };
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

export async function deleteLyricsAction(performanceId: string): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_lyrics", { p_performance_id: performanceId });
  revalidatePath(`/karaoke/${performanceId}`);
  return { ok: !error };
}
