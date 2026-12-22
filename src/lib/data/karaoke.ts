import "server-only";
import { createClient } from "@/lib/supabase/server";
import { finalizeTimings, type LyricLine } from "@/lib/domain/lyrics";
import type { CurrentUser } from "./session";

export type KaraokeData = {
  performance: {
    id: string;
    song_title: string;
    artist: string;
    track_url: string;
    original_url: string | null;
    source_platform: string;
    owner_display_name: string;
    performance_type: "solo" | "duet" | "group";
    queue_status: "waiting" | "next" | "performing" | "completed" | "skipped";
    application_status: "pending" | "approved" | "rejected" | "cancelled";
    video_has_lyrics: boolean;
    participants: string[];
    event_name: string;
  };
  lyrics: {
    lines: LyricLine[];
    offsetMs: number;
    rate: number;
    status: string;
    sourceType: string;
    sourceTitle: string | null;
    sourceDurationMs: number | null;
    syncLevel: string;
  } | null;
};

/** Loads a performance for Karaoke Mode. Returns null if the user isn't a member or admin. */
export async function getKaraokeData(performanceId: string, user: CurrentUser): Promise<KaraokeData | null> {
  const supabase = await createClient();
  const { data: p } = await supabase
    .from("performances")
    .select(
      "id, song_title, artist, track_url, original_url, source_platform, owner_user_id, owner_display_name, performance_type, queue_status, video_has_lyrics, application_status, events!performances_event_id_fkey(name), performance_participants(user_id, display_name)",
    )
    .eq("id", performanceId)
    .maybeSingle();
  if (!p) return null;
  const isMember = p.owner_user_id === user.id || p.performance_participants.some((x) => x.user_id === user.id);
  if (!isMember && !user.isAdmin) return null;

  const { data: lyr } = await supabase
    .from("lyrics")
    .select("id, offset_ms, lyrics_status, source_type, source_title, source_duration_ms, rate, synchronization_level")
    .eq("performance_id", performanceId)
    .maybeSingle();

  let lyrics: KaraokeData["lyrics"] = null;
  if (lyr) {
    const { data: rows } = await supabase
      .from("lyrics_lines")
      .select("id, line_text, start_time_ms, end_time_ms, display_order, lyrics_words(word_text, start_time_ms, end_time_ms, display_order)")
      .eq("lyrics_id", lyr.id)
      .order("display_order");
    const lines: LyricLine[] = (rows ?? []).map((r) => ({
      text: r.line_text,
      startMs: r.start_time_ms,
      endMs: r.end_time_ms,
      words: [...((r as { lyrics_words?: { word_text: string; start_time_ms: number; end_time_ms: number | null; display_order: number }[] }).lyrics_words ?? [])]
        .sort((a, b) => a.display_order - b.display_order)
        .map((w) => ({ text: w.word_text, startMs: w.start_time_ms, endMs: w.end_time_ms })),
    }));
    lyrics = {
      lines: finalizeTimings(lines),
      offsetMs: lyr.offset_ms,
      rate: Number(lyr.rate) || 1,
      status: lyr.lyrics_status,
      sourceType: lyr.source_type,
      sourceTitle: lyr.source_title,
      sourceDurationMs: lyr.source_duration_ms,
      syncLevel: lyr.synchronization_level,
    };
  }

  return {
    performance: {
      id: p.id,
      song_title: p.song_title,
      artist: p.artist,
      track_url: p.track_url,
      original_url: p.original_url,
      source_platform: p.source_platform,
      owner_display_name: p.owner_display_name,
      performance_type: p.performance_type,
      queue_status: p.queue_status,
      application_status: p.application_status,
      video_has_lyrics: p.video_has_lyrics,
      participants: p.performance_participants.map((x) => x.display_name),
      event_name: p.events?.name ?? "",
    },
    lyrics,
  };
}
