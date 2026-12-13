"use server";
import { createClient } from "@/lib/supabase/server";
import { findSongVersions, type SongVersions } from "@/lib/karaoke/versions";

/** Song lookup for the SongPicker (application form and karaoke screen). Signed-in users only. */
export async function findSongVersionsAction(
  artist: string,
  title: string,
): Promise<{ ok: true; versions: SongVersions } | { ok: false; error: "auth" | "empty" }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "auth" };
  if (!artist.trim() && !title.trim()) return { ok: false, error: "empty" };
  return { ok: true, versions: await findSongVersions(artist, title) };
}
