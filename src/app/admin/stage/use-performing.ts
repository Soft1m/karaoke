"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const EVERY_MS = 5_000;

/**
 * Id of the performance that is "performing" in the queue right now. Read in the browser on purpose: router.refresh()
 * falls back to a full page reload when the network drops, and that would cut the broadcast. On a failed read the
 * last known value stays.
 */
export function usePerforming(eventId: string | null): string | null {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    if (!eventId) return;
    const supabase = createClient();
    let stopped = false;
    let asked = 0;
    const read = async () => {
      const n = ++asked;
      const { data, error } = await supabase
        .from("performances")
        .select("id")
        .eq("event_id", eventId)
        .eq("application_status", "approved")
        .eq("queue_status", "performing")
        .limit(1);
      if (!stopped && !error && n === asked) setId(data[0]?.id ?? null);
    };
    void read();
    const channel = supabase
      .channel(`stage-air:${eventId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "performances", filter: `event_id=eq.${eventId}` }, () => void read())
      .subscribe();
    const timer = setInterval(() => void read(), EVERY_MS); // when the socket is down
    return () => {
      stopped = true;
      clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [eventId]);
  return id;
}
