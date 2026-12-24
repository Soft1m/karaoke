import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/supabase/database.types";

/** Admin view: all events including drafts (RLS lets admins see them). */
export const listEventsForAdmin = cache(async (): Promise<Tables<"events">[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("events").select("*").order("created_at", { ascending: false });
  return data ?? [];
});

/** The event admins work on by default: the newest one that isn't completed, else the newest. */
export const getAdminCurrentEvent = cache(async (): Promise<Tables<"events"> | null> => {
  const events = await listEventsForAdmin();
  return events.find((e) => e.status !== "completed") ?? events[0] ?? null;
});
