"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/data/session";

type Result = { ok: boolean };
export type ProfileField = "display_name" | "discord_nickname" | "twitch_nickname" | "avatar_url";
export type ProfileResult = { ok: boolean; field?: ProfileField };

export async function setRoleAction(userId: string, role: "user" | "admin"): Promise<Result> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_user_role", { p_user_id: userId, p_role: role });
  revalidatePath("/admin/users", "layout");
  return { ok: !error };
}

export async function setStatusAction(userId: string, status: "active" | "disabled"): Promise<Result> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_user_status", { p_user_id: userId, p_status: status });
  revalidatePath("/admin/users", "layout");
  return { ok: !error };
}

export async function deleteUserAction(userId: string): Promise<Result> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_delete_user", { p_user_id: userId });
  if (error) return { ok: false };
  revalidatePath("/", "layout");
  redirect("/admin/users?deleted=1");
}

const publicProfileSchema = z.object({
  display_name: z.string().trim().min(1).max(40),
  discord_nickname: z.string().trim().max(64).transform((v) => v || null),
  twitch_nickname: z.string().trim().max(64).transform((v) => v || null),
  avatar_url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === "" || /^https:\/\/\S+$/i.test(v))
    .transform((v) => v || null),
});

export async function updatePublicProfileAction(userId: string, _prev: ProfileResult | null, formData: FormData): Promise<ProfileResult> {
  await requireAdmin();
  const parsed = publicProfileSchema.safeParse({
    display_name: String(formData.get("display_name") ?? ""),
    discord_nickname: String(formData.get("discord_nickname") ?? ""),
    twitch_nickname: String(formData.get("twitch_nickname") ?? ""),
    avatar_url: String(formData.get("avatar_url") ?? ""),
  });
  if (!parsed.success) return { ok: false, field: parsed.error.issues[0].path[0] as ProfileField };
  const supabase = await createClient();
  // Direct admin update → recorded by the audit trigger
  const { data, error } = await supabase.from("profiles").update(parsed.data).eq("id", userId).select("id");
  revalidatePath("/", "layout");
  return { ok: !error && data.length > 0 };
}
