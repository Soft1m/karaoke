import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Whether the member already has an application for this event (pending ones are not in the public queue). */
export async function hasApplication(eventId: string, userId: string): Promise<boolean> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("performances")
    .select("id", { count: "exact", head: true })
    .eq("event_id", eventId)
    .eq("owner_user_id", userId)
    .neq("application_status", "cancelled");
  return (count ?? 0) > 0;
}
