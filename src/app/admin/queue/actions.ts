"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/data/session";
import type { Enums } from "@/lib/supabase/database.types";

type Result = { ok: true } | { ok: false };

function done(error: unknown): Result {
  revalidatePath("/", "layout");
  return error ? { ok: false } : { ok: true };
}

export async function setStatusAction(performanceId: string, status: Enums<"queue_status">): Promise<Result> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_queue_status", { p_performance_id: performanceId, p_status: status });
  return done(error);
}

export async function advanceAction(eventId: string): Promise<Result> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("advance_queue", { p_event_id: eventId });
  return done(error);
}

export async function reorderAction(eventId: string, ids: string[]): Promise<Result> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("reorder_queue", { p_event_id: eventId, p_ids: ids });
  return done(error);
}

export async function removeAction(performanceId: string): Promise<Result> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_remove_performance", { p_performance_id: performanceId });
  return done(error);
}

export async function reviewAction(performanceId: string, decision: "approved" | "rejected"): Promise<Result> {
  await requireAdmin();
  const supabase = await createClient();
  // Direct admin update → recorded by the audit trigger
  const { error } = await supabase.from("performances").update({ application_status: decision }).eq("id", performanceId);
  return done(error);
}
