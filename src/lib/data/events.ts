import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/supabase/database.types";

/**
 * MVP: one active event. Picks the most relevant visible event:
 * live > registration open > registration closed > most recent completed.
 */
export async function getActiveEvent(): Promise<Tables<"events"> | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("events")
    .select("*")
    .neq("status", "draft")
    .order("starts_at", { ascending: false, nullsFirst: false })
    .limit(20);
  if (!data?.length) return null;
  const priority = ["live", "registration_open", "registration_closed", "completed"] as const;
  for (const status of priority) {
    const match = data.find((e) => e.status === status);
    if (match) return match;
  }
  return data[0];
}
