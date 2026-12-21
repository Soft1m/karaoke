"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/data/session";
import { applicationSchema, mapApplicationDbError } from "@/lib/domain/application";

export type AdminAppState =
  | { status: "idle" }
  | { status: "saved"; id: string }
  | { status: "error"; field?: string; code: string };

const extra = z.object({
  id: z.string().uuid().nullable(),
  owner_user_id: z.string().uuid().nullable(),
  owner_display_name: z.string().trim().max(40),
  application_status: z.enum(["pending", "approved", "rejected", "cancelled"]),
});

export async function saveAdminApplication(_prev: AdminAppState, formData: FormData): Promise<AdminAppState> {
  await requireAdmin();
  let participants: unknown = [];
  try {
    participants = JSON.parse(String(formData.get("participants") ?? "[]"));
  } catch {
    /* keep empty */
  }
  const base = applicationSchema.safeParse({
    event_id: String(formData.get("event_id") ?? ""),
    performance_type: String(formData.get("performance_type") ?? ""),
    song_title: String(formData.get("song_title") ?? ""),
    artist: String(formData.get("artist") ?? ""),
    track_url: String(formData.get("track_url") ?? ""),
    additional_notes: String(formData.get("additional_notes") ?? ""),
    participants,
  });
  const ext = extra.safeParse({
    id: String(formData.get("id") ?? "") || null,
    owner_user_id: String(formData.get("owner_user_id") ?? "") || null,
    owner_display_name: String(formData.get("owner_display_name") ?? ""),
    application_status: String(formData.get("application_status") ?? "approved"),
  });
  if (!base.success) {
    const issue = base.error.issues[0];
    return { status: "error", field: String(issue.path[0] ?? "form"), code: issue.message };
  }
  if (!ext.success) return { status: "error", code: "generic" };
  if (!ext.data.id && !ext.data.owner_user_id && !ext.data.owner_display_name) {
    return { status: "error", field: "owner", code: "ownerRequired" };
  }

  const v = base.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_save_performance", {
    p_id: ext.data.id,
    p_event_id: v.event_id,
    p_owner_user_id: ext.data.owner_user_id,
    p_owner_display_name: ext.data.owner_display_name || null,
    p_performance_type: v.performance_type,
    p_song_title: v.song_title,
    p_artist: v.artist,
    p_track_url: v.track_url,
    p_source_platform: v.source_platform,
    p_additional_notes: v.additional_notes,
    p_application_status: ext.data.application_status,
    p_participants: v.participants,
  });
  if (error || !data) {
    const m = error?.message ?? "";
    if (m.includes("duplicate key") || m.includes("one_per_user")) return { status: "error", code: "duplicate" };
    if (m.includes("main performer")) return { status: "error", field: "participants", code: "ownerAsParticipant" };
    const key = mapApplicationDbError(m);
    if (key === "participants") return { status: "error", field: "participants", code: `participants:${v.performance_type}` };
    return { status: "error", code: key === "eventFull" ? "eventFull" : "generic" };
  }
  revalidatePath("/", "layout");
  return { status: "saved", id: data };
}

export type StatusChangeResult = { ok: true } | { ok: false; code: "generic" | "eventFull" | "notFound" };

/**
 * Inline "Approve / Reject" from the applications table. Goes through the same admin_save_performance RPC
 * as the edit form (admin check in the RPC + one "performance.update" audit entry), keeping every other field as is.
 */
export async function setApplicationStatusAction(id: string, status: "approved" | "rejected"): Promise<StatusChangeResult> {
  await requireAdmin();
  const input = z.object({ id: z.string().uuid(), status: z.enum(["approved", "rejected"]) }).safeParse({ id, status });
  if (!input.success) return { ok: false, code: "generic" };

  const supabase = await createClient();
  const { data: p } = await supabase
    .from("performances")
    .select("*, performance_participants(user_id, display_name, created_at)")
    .eq("id", input.data.id)
    .maybeSingle();
  if (!p) return { ok: false, code: "notFound" };

  const participants = [...p.performance_participants]
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map(({ user_id, display_name }) => ({ user_id, display_name }));
  const { error } = await supabase.rpc("admin_save_performance", {
    p_id: p.id,
    p_event_id: p.event_id,
    p_owner_user_id: p.owner_user_id,
    p_owner_display_name: p.owner_display_name,
    p_performance_type: p.performance_type,
    p_song_title: p.song_title,
    p_artist: p.artist,
    p_track_url: p.track_url,
    p_source_platform: p.source_platform,
    p_additional_notes: p.additional_notes,
    p_application_status: input.data.status,
    p_participants: participants,
  });
  if (error) return { ok: false, code: mapApplicationDbError(error.message) === "eventFull" ? "eventFull" : "generic" };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateTrackUrlAction(performanceId: string, url: string): Promise<{ ok: boolean }> {
  await requireAdmin();
  const { normalizeTrackUrl, detectSourcePlatform } = await import("@/lib/domain/media");
  const normalized = normalizeTrackUrl(url);
  if (!normalized) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase
    .from("performances")
    .update({ track_url: normalized, source_platform: detectSourcePlatform(normalized) })
    .eq("id", performanceId);
  revalidatePath("/admin", "layout");
  return { ok: !error };
}
