import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Organizer notes by performance id. The database gives them to the applicant and to admins only. */
export async function getNotes(performanceIds: string[]): Promise<Map<string, string>> {
  if (!performanceIds.length) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("performance_notes", { p_ids: performanceIds });
  // An empty field would look like "no notes", and saving the form would then erase them.
  if (error) throw error;
  return new Map((data ?? []).flatMap((r) => (r.notes ? [[r.performance_id, r.notes] as const] : [])));
}
