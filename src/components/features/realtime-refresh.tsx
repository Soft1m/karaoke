"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { lazyClient } from "@/lib/supabase/lazy-client";

/**
 * Listens to Supabase Realtime for queue/event changes and re-renders the
 * server components (router.refresh). Payloads are ignored on purpose: data is
 * always re-read through RLS, so nothing private can leak via the socket.
 */
export function RealtimeRefresh({ eventId }: { eventId: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let gone = false;
    let unsubscribe = () => {};
    const refresh = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 300);
    };

    let wasDisconnected = false;
    void lazyClient()
      .then((supabase) => {
        if (gone) return;
        const channel = supabase
          .channel(`queue:${eventId}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "performances", filter: `event_id=eq.${eventId}` }, refresh)
          .on("postgres_changes", { event: "*", schema: "public", table: "events", filter: `id=eq.${eventId}` }, refresh)
          .on("postgres_changes", { event: "*", schema: "public", table: "performance_participants" }, refresh)
          .subscribe((status) => {
            if (status === "SUBSCRIBED" && wasDisconnected) refresh(); // catch up after reconnect
            if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") wasDisconnected = true;
          });
        unsubscribe = () => void supabase.removeChannel(channel);
      })
      .catch((e) => console.error(e)); // no live updates; the page itself still works

    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (timer.current) clearTimeout(timer.current);
      unsubscribe();
    };
  }, [eventId, router]);

  return null;
}
