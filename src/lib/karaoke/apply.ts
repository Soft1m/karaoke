import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { detectSourcePlatform, normalizeTrackUrl } from "@/lib/domain/media";
import { importLrclib } from "./lyrics-store";

export type VersionChoice = {
  originalUrl?: string | null; // "with singer" — paired with lrclibId
  lrclibId?: number | null;
  minusUrl?: string | null; // karaoke / minus
  minusHasLyrics?: boolean;
};

/** Applies a chosen song version (karaoke screen and application form). */
export async function applyVersion(
  supabase: SupabaseClient<Database>,
  performanceId: string,
  choice: VersionChoice,
): Promise<boolean> {
  let ok = true;
  if (choice.originalUrl !== undefined) {
    const url = choice.originalUrl ? normalizeTrackUrl(choice.originalUrl) : null;
    const { error } = await supabase.rpc("set_original_url", { p_performance_id: performanceId, p_url: url });
    ok &&= !error;
  }
  if (choice.minusUrl) {
    const url = normalizeTrackUrl(choice.minusUrl);
    if (url) {
      const { error } = await supabase.rpc("set_track_url", {
        p_performance_id: performanceId,
        p_track_url: url,
        p_source_platform: detectSourcePlatform(url),
      });
      ok &&= !error;
      await supabase.rpc("set_video_has_lyrics", { p_performance_id: performanceId, p_value: !!choice.minusHasLyrics });
    }
  }
  if (choice.lrclibId) ok &&= !!(await importLrclib(supabase, performanceId, choice.lrclibId));
  return ok;
}

