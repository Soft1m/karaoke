import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/supabase/database.types";

export type CurrentUser = {
  id: string;
  profile: Tables<"profiles">;
  isAdmin: boolean;
};

/**
 * The signed-in user with their profile, or null. Cached per request.
 * The email address is intentionally not returned.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (!profile) return null;

  return {
    id: user.id,
    profile,
    isAdmin: profile.role === "admin" && profile.status === "active",
  };
});

export async function requireUser(nextPath = "/me/profile"): Promise<CurrentUser> {
  const current = await getCurrentUser();
  if (!current) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return current;
}

/** Server-side admin gate. RLS enforces the same rule in the database. */
export async function requireAdmin(): Promise<CurrentUser> {
  const current = await requireUser("/admin");
  if (!current.isAdmin) redirect("/");
  return current;
}
