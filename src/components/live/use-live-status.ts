"use client";
import { useEffect, useState } from "react";
import { lazyClient } from "@/lib/supabase/lazy-client";
import type { LiveStatus } from "@/lib/domain/live";

/**
 * The performance's queue status, kept current over Realtime. It re-reads one row through RLS instead of refreshing
 * the page (RealtimeRefresh): a failed page refresh must never take down a karaoke screen that is on air.
 */
export function useLiveStatus(performanceId: string, initial: LiveStatus): LiveStatus {
  const [status, setStatus] = useState(initial);
  useEffect(() => {
    let gone = false;
    let latest = 0;
    let read = async () => {};
    let unsubscribe = () => {};
    void lazyClient()
      .then((supabase) => {
        if (gone) return;
        read = async () => {
          const n = ++latest;
          const { data } = await supabase.from("performances").select("application_status, queue_status").eq("id", performanceId).maybeSingle();
          // Ignore answers that arrive out of order; on a failed read keep what we know (the server checks again anyway).
          if (data && !gone && n === latest) setStatus(data);
        };
        const channel = supabase
          .channel(`live-status:${performanceId}`)
          .on("postgres_changes", { event: "UPDATE", schema: "public", table: "performances", filter: `id=eq.${performanceId}` }, () => void read())
          .subscribe((s) => {
            if (s === "SUBSCRIBED") void read(); // also catches up after a reconnect
          });
        unsubscribe = () => void supabase.removeChannel(channel);
      })
      .catch((e) => console.error(e));
    const onVisible = () => document.visibilityState === "visible" && void read();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", onVisible);
      unsubscribe();
    };
  }, [performanceId]);
  return status;
}
