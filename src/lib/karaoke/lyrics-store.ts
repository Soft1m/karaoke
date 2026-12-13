import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { parseLyrics, type LyricLine } from "@/lib/domain/lyrics";
import { getLrclibById } from "@/lib/lyrics/lrclib";

type Client = SupabaseClient<Database>;

function toPayload(lines: LyricLine[]) {
  return lines.map((l) => ({
    text: l.text,
    start_ms: l.startMs,
    end_ms: l.endMs,
    words: l.words.map((w) => ({ text: w.text, start_ms: w.startMs, end_ms: w.endMs })),
  }));
}

/** Saves lyrics (RLS/RPC enforce who may) and resets offset/tempo for the new timings. */
export async function saveLyrics(
  supabase: Client,
  performanceId: string,
  lines: LyricLine[],
  source: { type: string; id?: string; title?: string; durationMs?: number | null },
  offsetMs = 0,
): Promise<boolean> {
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
  await supabase.rpc("set_lyrics_timing", { p_performance_id: performanceId, p_offset_ms: offsetMs, p_rate: 1 });
  return true;
}

/** Imports one LRCLIB entry by id. Returns the parsed lines on success. */
export async function importLrclib(
  supabase: Client,
  performanceId: string,
  lrclibId: number,
): Promise<{ lines: LyricLine[]; sourceTitle: string; sourceDurationMs: number } | null> {
  const t = await getLrclibById(lrclibId);
  if (!t) return null;
  const lines = parseLyrics(t.syncedLyrics ?? t.plainLyrics ?? "");
  if (!lines.length) return null;
  const sourceTitle = `${t.artistName} — ${t.trackName}`;
  const sourceDurationMs = Math.round(t.duration * 1000);
  const ok = await saveLyrics(supabase, performanceId, lines, { type: "lrclib", id: String(t.id), title: sourceTitle, durationMs: sourceDurationMs });
  return ok ? { lines, sourceTitle, sourceDurationMs } : null;
}
