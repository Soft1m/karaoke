import "server-only";
import { createClient } from "@/lib/supabase/server";

export type AdminScoreRow = {
  performance_id: string;
  position: number | null;
  performer: string;
  participants: string[];
  song_title: string;
  artist: string;
  vote_count: number;
  total_points: number;
  votes: { id: string; rating: number; voter: string | null; updated_at: string }[];
};

const PAGE = 1000;

/** Every vote of the event. The API returns at most 1000 rows per request, and a month-long contest can pass that. */
async function getEventVotes(supabase: Awaited<ReturnType<typeof createClient>>, eventId: string) {
  const page = (from: number) =>
    supabase
      .from("votes")
      .select("id, performance_id, rating, updated_at, profiles(display_name), performances!inner(event_id)")
      .eq("performances.event_id", eventId)
      .order("updated_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1);
  const all: NonNullable<Awaited<ReturnType<typeof page>>["data"]> = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from);
    if (error) throw error;
    all.push(...data);
    if (data.length < PAGE) return all;
  }
}

/** Full scoring view for admins (RLS: performance_scores and all votes are admin-only). */
export async function getAdminScores(eventId: string): Promise<AdminScoreRow[]> {
  const supabase = await createClient();
  const [perfs, scores, positions, votes] = await Promise.all([
    supabase
      .from("performances")
      .select("id, owner_display_name, song_title, artist, queue_status, performance_participants(display_name)")
      .eq("event_id", eventId)
      .eq("application_status", "approved"),
    supabase.from("performance_scores").select("*").eq("event_id", eventId),
    supabase.from("leaderboard_positions").select("performance_id, position").eq("event_id", eventId),
    getEventVotes(supabase, eventId),
  ]);
  // A failed read must not look like "no votes yet".
  const failed = perfs.error ?? scores.error ?? positions.error;
  if (failed) throw failed;

  const votesBy = new Map<string, AdminScoreRow["votes"]>();
  for (const v of votes) {
    const list = votesBy.get(v.performance_id) ?? [];
    list.push({ id: v.id, rating: v.rating, voter: v.profiles?.display_name ?? null, updated_at: v.updated_at });
    votesBy.set(v.performance_id, list);
  }
  const scoreBy = new Map((scores.data ?? []).map((s) => [s.performance_id, s]));
  const posBy = new Map((positions.data ?? []).map((p) => [p.performance_id, p.position]));

  return (perfs.data ?? [])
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
        vote_count: s?.vote_count ?? 0,
        total_points: s?.total_points ?? 0,
        votes: votesBy.get(p.id) ?? [],
      };
    })
    .sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9) || a.performer.localeCompare(b.performer));
}
