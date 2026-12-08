"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseProfile, type FieldErrors } from "@/lib/domain/profile";

export type ProfileFormState =
  | { status: "idle" }
  | { status: "saved" }
  | { status: "error"; errors?: FieldErrors; message?: string };

export async function updateProfile(_prev: ProfileFormState, formData: FormData): Promise<ProfileFormState> {
  const parsed = parseProfile({
    display_name: String(formData.get("display_name") ?? ""),
    discord_nickname: String(formData.get("discord_nickname") ?? ""),
    twitch_nickname: String(formData.get("twitch_nickname") ?? ""),
    avatar_url: String(formData.get("avatar_url") ?? ""),
    contact_information: String(formData.get("contact_information") ?? ""),
    contact_is_public: formData.get("contact_is_public") === "on",
  });
  if (!parsed.ok) return { status: "error", errors: parsed.errors };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: "error", message: "unauthenticated" };

  const { contact_information, contact_is_public, ...profile } = parsed.data;
  const [p, c] = await Promise.all([
    supabase.from("profiles").update(profile).eq("id", user.id),
    supabase
      .from("profile_contacts")
      .update({ contact_information, is_public: contact_is_public && !!contact_information })
      .eq("user_id", user.id),
  ]);
  if (p.error || c.error) return { status: "error", message: "save_failed" };

  revalidatePath("/", "layout");
  return { status: "saved" };
}

export async function requestDeletion() {
  const supabase = await createClient();
  await supabase.rpc("request_account_deletion");
  revalidatePath("/me/profile");
}

export async function cancelDeletion() {
  const supabase = await createClient();
  await supabase.rpc("cancel_account_deletion");
  revalidatePath("/me/profile");
}
