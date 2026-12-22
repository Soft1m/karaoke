"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/data/session";
import { parseEvent, type EventErrors } from "@/lib/domain/event";

export type EventFormState =
  | { status: "idle" }
  | { status: "saved"; id: string }
  | { status: "error"; id: string | null; errors: EventErrors };

export async function saveEvent(_prev: EventFormState, formData: FormData): Promise<EventFormState> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "") || null;
  const parsed = parseEvent({
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    starts_at: String(formData.get("starts_at") ?? ""),
    registration_start: String(formData.get("registration_start") ?? ""),
    registration_end: String(formData.get("registration_end") ?? ""),
    max_performances: String(formData.get("max_performances") ?? ""),
    cover_url: String(formData.get("cover_url") ?? ""),
    status: String(formData.get("status") ?? "draft"),
    is_public: formData.get("is_public") === "on",
    auto_approve: formData.get("auto_approve") === "on",
  });
  if (!parsed.ok) return { status: "error", id, errors: parsed.errors };

  const supabase = await createClient();
  const query = id
    ? supabase.from("events").update(parsed.data).eq("id", id).select("id").single()
    : supabase.from("events").insert(parsed.data).select("id").single();
  const { data, error } = await query;
  if (error || !data) return { status: "error", id, errors: { form: "generic" } };

  revalidatePath("/", "layout");
  return { status: "saved", id: data.id };
}
