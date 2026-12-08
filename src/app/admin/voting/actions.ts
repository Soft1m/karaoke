"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/data/session";

type Result = { ok: boolean };

async function rpc(fn: () => PromiseLike<{ error: unknown }>): Promise<Result> {
  await requireAdmin();
  const { error } = await fn();
  revalidatePath("/", "layout");
  return { ok: !error };
}

export async function setVotingOpenAction(eventId: string, open: boolean) {
  const supabase = await createClient();
  return rpc(() => supabase.rpc("set_voting_open", { p_event_id: eventId, p_open: open }));
}

export async function deleteVoteAction(voteId: string) {
  const supabase = await createClient();
  return rpc(() => supabase.rpc("admin_delete_vote", { p_vote_id: voteId }));
}

export async function resetVotesAction(eventId: string) {
  const supabase = await createClient();
  return rpc(() => supabase.rpc("reset_votes", { p_event_id: eventId }));
}

export async function finalizeAction(eventId: string) {
  const supabase = await createClient();
  return rpc(() => supabase.rpc("finalize_results", { p_event_id: eventId }));
}

export async function unfinalizeAction(eventId: string) {
  const supabase = await createClient();
  return rpc(() => supabase.rpc("unfinalize_results", { p_event_id: eventId }));
}
