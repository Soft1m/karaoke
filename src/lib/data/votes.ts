import "server-only";
import { createClient } from "@/lib/supabase/server";

/** The current user's ratings for one event: performance_id → rating. RLS returns only own votes. */
export async function getMyVotes(eventId: string, userId: string): Promise<Record<string, number>> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("votes")
    .select("performance_id, rating, performances!inner(event_id)")
    .eq("voter_user_id", userId)
    .eq("performances.event_id", eventId);
  return Object.fromEntries((data ?? []).map((v) => [v.performance_id, v.rating]));
}

export type VoteHistoryItem = {
  id: string;
  rating: number;
  updated_at: string;
  song_title: string;
  artist: string;
  performer: string;
  event_name: string;
};

export async function getMyVoteHistory(userId: string): Promise<VoteHistoryItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("votes")
    .select("id, rating, updated_at, performances(song_title, artist, owner_display_name, events!performances_event_id_fkey(name))")
    .eq("voter_user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(200);
  return (data ?? []).map((v) => ({
    id: v.id,
    rating: v.rating,
    updated_at: v.updated_at,
    song_title: v.performances?.song_title ?? "—",
    artist: v.performances?.artist ?? "",
    performer: v.performances?.owner_display_name ?? "",
    event_name: v.performances?.events?.name ?? "",
  }));
}

export type PublicLeaderboardRow = {
  position: number;
  performance_id: string;
  song_title: string;
  artist: string;
  owner_display_name: string;
  owner_user_id: string | null;
  avatar_url: string | null;
  participants: string[];
};

/** Positions only — points are never selected here. */
export async function getPublicLeaderboard(eventId: string): Promise<PublicLeaderboardRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("leaderboard_positions")
    .select(
      "position, performance_id, performances(song_title, artist, owner_display_name, owner_user_id, profiles(avatar_url), performance_participants(display_name))",
    )
    .eq("event_id", eventId)
    .order("position", { ascending: true });
  return (data ?? [])
    .filter((r) => r.performances)
    .map((r) => ({
      position: r.position,
      performance_id: r.performance_id,
      song_title: r.performances!.song_title,
      artist: r.performances!.artist,
      owner_display_name: r.performances!.owner_display_name,
      owner_user_id: r.performances!.owner_user_id,
      avatar_url: r.performances!.profiles?.avatar_url ?? null,
      participants: r.performances!.performance_participants.map((p) => p.display_name),
    }));
}
