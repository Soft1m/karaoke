"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const EVERY_MS = 15_000;

/**
 * Fallback for live totals. New votes normally arrive through RealtimeRefresh: every vote rewrites the event's rows in
 * leaderboard_positions, which is in the realtime publication (votes and performance_scores are not). If that socket is
 * down, this asks for the newest score timestamp (one tiny row, admin-only by RLS) while the tab is visible and
 * refreshes the page only when it moved.
 */
export function ScoreWatcher({ eventId }: { eventId: string }) {
  const router = useRouter();
  useEffect(() => {
    const supabase = createClient();
    let last: string | null | undefined;
    let stopped = false;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const { data, error } = await supabase
        .from("performance_scores")
        .select("updated_at")
        .eq("event_id", eventId)
        .order("updated_at", { ascending: false })
        .limit(1);
      if (stopped || error) return;
      const newest = data[0]?.updated_at ?? null;
      if (last !== undefined && newest !== last) router.refresh();
      last = newest;
    };
    void check();
    const id = setInterval(() => void check(), EVERY_MS);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [eventId, router]);
  return null;
}
