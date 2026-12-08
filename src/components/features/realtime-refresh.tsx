"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Listens to Supabase Realtime for queue/event changes and re-renders the
 * server components (router.refresh). Payloads are ignored on purpose: data is
 * always re-read through RLS, so nothing private can leak via the socket.
 */
export function RealtimeRefresh({ eventId }: { eventId: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const refresh = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 300);
    };

    let wasDisconnected = false;
    const channel = supabase
      .channel(`queue:${eventId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "performances", filter: `event_id=eq.${eventId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "events", filter: `id=eq.${eventId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "performance_participants" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "leaderboard_positions", filter: `event_id=eq.${eventId}` }, refresh)
      .subscribe((status) => {
        if (status === "SUBSCRIBED" && wasDisconnected) refresh(); // catch up after reconnect
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") wasDisconnected = true;
      });

    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      if (timer.current) clearTimeout(timer.current);
      supabase.removeChannel(channel);
    };
  }, [eventId, router]);

  return null;
}
