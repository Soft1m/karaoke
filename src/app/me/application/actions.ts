"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { mapApplicationDbError, parseApplication, type ApplicationErrors } from "@/lib/domain/application";
import { applyVersion } from "@/lib/karaoke/apply";

export type ApplicationFormState =
  | { status: "idle" }
  | { status: "saved" }
  | { status: "created"; id: string }
  | { status: "error"; errors: ApplicationErrors };

export async function saveApplication(_prev: ApplicationFormState, formData: FormData): Promise<ApplicationFormState> {
  let participants: unknown = [];
  try {
    participants = JSON.parse(String(formData.get("participants") ?? "[]"));
  } catch {
    participants = [];
  }
  const parsed = parseApplication({
    event_id: String(formData.get("event_id") ?? ""),
    performance_type: String(formData.get("performance_type") ?? ""),
    song_title: String(formData.get("song_title") ?? ""),
    artist: String(formData.get("artist") ?? ""),
    track_url: String(formData.get("track_url") ?? ""),
    additional_notes: String(formData.get("additional_notes") ?? ""),
    participants,
  });
  if (!parsed.ok) return { status: "error", errors: parsed.errors };

  const v = parsed.data;
  const supabase = await createClient();
  // Which of the member's songs is being edited; empty = a new one.
  const editing = String(formData.get("performance_id") ?? "") || null;
  const { data: previous } = editing
    ? await supabase.from("performances").select("song_title, artist, track_url").eq("id", editing).maybeSingle()
    : { data: null };
  const { data: perfId, error } = await supabase.rpc("save_application", {
    p_performance_id: editing, // null creates a new application
    p_event_id: v.event_id,
    p_performance_type: v.performance_type,
    p_song_title: v.song_title,
    p_artist: v.artist,
    p_track_url: v.track_url,
    p_source_platform: v.source_platform,
    p_additional_notes: v.additional_notes,
    p_participants: v.participants,
  });
  if (error) {
    const key = mapApplicationDbError(error.message);
    return {
      status: "error",
      errors: key === "participants" ? { participants: `participants:${v.performance_type}` } : { form: key },
    };
  }

  // Song versions picked in the SongPicker: original recording + its synced lyrics, karaoke video
  if (perfId) {
    const originalUrl = String(formData.get("original_url") ?? "") || null;
    const lrclibId = Number(formData.get("lrclib_id")) || null;
    // A different song (new name AND new track, not just a fixed typo): the recording and lyrics saved for the
    // old one must not play on the karaoke screen.
    const otherSong =
      !!previous && previous.track_url !== v.track_url && (previous.song_title !== v.song_title || previous.artist !== v.artist);
    if (otherSong && !lrclibId) await supabase.rpc("delete_lyrics", { p_performance_id: perfId });
    if (originalUrl || lrclibId || otherSong) await applyVersion(supabase, perfId, { originalUrl, lrclibId });
    // Empty = the track wasn't touched in this edit: keep the saved flag.
    const videoHasLyrics = String(formData.get("video_has_lyrics") ?? "");
    if (videoHasLyrics) await supabase.rpc("set_video_has_lyrics", { p_performance_id: perfId, p_value: videoHasLyrics === "1" });
  }

  revalidatePath("/", "layout");
  return !editing && perfId ? { status: "created", id: perfId } : { status: "saved" };
}

export async function cancelApplication(performanceId: string): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false };
  // .select(): when RLS hides the row (registration closed, or the member is on stage / has sung),
  // the update changes 0 rows without an error; that is a failure too.
  const { data, error } = await supabase
    .from("performances")
    .update({ application_status: "cancelled" })
    .eq("id", performanceId)
    .eq("owner_user_id", user.id)
    .select("id");
  revalidatePath("/", "layout");
  return { ok: !error && (data?.length ?? 0) > 0 };
}

export type MemberOption = { id: string; display_name: string; avatar_url: string | null; discord_nickname: string | null };

/** Member search for adding co-performers (public profile fields only). */
export async function searchMembers(query: string): Promise<MemberOption[]> {
  const q = query.replace(/[%_,()\\*."']/g, " ").trim().slice(0, 40);
  if (q.length < 2) return [];
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  const { data } = await supabase
    .from("profiles")
    .select("id, display_name, avatar_url, discord_nickname")
    .eq("status", "active")
    .neq("id", user.id)
    .or(`display_name.ilike.%${q}%,discord_nickname.ilike.%${q}%`)
    .order("display_name")
    .limit(8);
  return data ?? [];
}
