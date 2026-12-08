import "server-only";
import { createClient } from "@/lib/supabase/server";

export type AdminScoreRow = {
  performance_id: string;
  position: number | null;
  performer: string;
  participants: string[];
  song_title: string;
  artist: string;
  average_rating: number;
  vote_count: number;
  total_points: number;
  votes: { id: string; rating: number; voter: string | null; updated_at: string }[];
};

/** Full scoring view for admins (RLS: performance_scores and all votes are admin-only). */
export async function getAdminScores(eventId: string): Promise<AdminScoreRow[]> {
  const supabase = await createClient();
  const [{ data: perfs }, { data: scores }, { data: positions }, { data: votes }] = await Promise.all([
    supabase
      .from("performances")
      .select("id, owner_display_name, song_title, artist, queue_status, performance_participants(display_name)")
      .eq("event_id", eventId)
      .eq("application_status", "approved"),
    supabase.from("performance_scores").select("*").eq("event_id", eventId),
    supabase.from("leaderboard_positions").select("performance_id, position").eq("event_id", eventId),
    supabase
      .from("votes")
      .select("id, performance_id, rating, updated_at, profiles(display_name), performances!inner(event_id)")
      .eq("performances.event_id", eventId)
      .order("updated_at", { ascending: false }),
  ]);

  const scoreBy = new Map((scores ?? []).map((s) => [s.performance_id, s]));
  const posBy = new Map((positions ?? []).map((p) => [p.performance_id, p.position]));

  return (perfs ?? [])
    .filter((p) => p.queue_status === "completed" || scoreBy.has(p.id))
    .map((p) => {
      const s = scoreBy.get(p.id);
      return {
        performance_id: p.id,
        position: posBy.get(p.id) ?? null,
        performer: p.owner_display_name,
        participants: p.performance_participants.map((x) => x.display_name),
        song_title: p.song_title,
        artist: p.artist,
        average_rating: Number(s?.average_rating ?? 0),
        vote_count: s?.vote_count ?? 0,
        total_points: s?.total_points ?? 0,
        votes: (votes ?? [])
          .filter((v) => v.performance_id === p.id)
          .map((v) => ({ id: v.id, rating: v.rating, voter: v.profiles?.display_name ?? null, updated_at: v.updated_at })),
      };
    })
    .sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9) || a.performer.localeCompare(b.performer));
}
