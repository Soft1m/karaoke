"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { mapApplicationDbError, parseApplication, type ApplicationErrors } from "@/lib/domain/application";
import { searchYouTubeVideos } from "@/lib/youtube/search";
import type { TrackVideo } from "@/lib/youtube/match";

export type ApplicationFormState =
  | { status: "idle" }
  | { status: "saved" }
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
  const { data: perfId, error } = await supabase.rpc("save_my_application", {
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

  // A karaoke video picked from the search already shows lyrics
  if (perfId && formData.get("video_has_lyrics") === "1") {
    await supabase.rpc("set_video_has_lyrics", { p_performance_id: perfId, p_value: true });
  }

  revalidatePath("/", "layout");
  return { status: "saved" };
}

export async function searchKaraokeTracks(
  query: string,
): Promise<{ ok: true; videos: TrackVideo[] } | { ok: false; error: "notConfigured" | "generic" }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "generic" };
  const videos = await searchYouTubeVideos(`${query} karaoke`);
  if (videos === null) return { ok: false, error: "notConfigured" };
  return { ok: true, videos: [...videos].sort((a, b) => Number(b.hasLyrics) - Number(a.hasLyrics)) };
}

export async function cancelApplication(performanceId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  await supabase
    .from("performances")
    .update({ application_status: "cancelled" })
    .eq("id", performanceId)
    .eq("owner_user_id", user.id);
  revalidatePath("/", "layout");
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
