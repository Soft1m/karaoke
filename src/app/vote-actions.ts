"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type VoteResult = { ok: true } | { ok: false; error: "closed" | "own" | "notCompleted" | "generic" };

export async function castVote(performanceId: string, rating: number): Promise<VoteResult> {
  if (!Number.isInteger(rating)) return { ok: false, error: "generic" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cast_vote", { p_performance_id: performanceId, p_rating: rating });
  if (error) {
    const m = error.message;
    if (m.includes("closed")) return { ok: false, error: "closed" };
    if (m.includes("own performance")) return { ok: false, error: "own" };
    if (m.includes("completed")) return { ok: false, error: "notCompleted" };
    return { ok: false, error: "generic" };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
