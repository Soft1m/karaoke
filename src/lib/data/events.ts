import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/supabase/database.types";
import { getDictionary } from "@/lib/i18n/server";

/**
 * MVP: one active event. Picks the most relevant visible event:
 * live > registration open > registration closed > most recent completed.
 * Cached per request: the site header and the page both ask for it.
 */
export const getActiveEvent = cache(async (): Promise<Tables<"events"> | null> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("events")
    .select("*")
    .neq("status", "draft")
    .order("starts_at", { ascending: false, nullsFirst: false })
    .limit(20);
  if (!data?.length) return null;
  const priority = ["live", "registration_open", "registration_closed", "completed"] as const;
  for (const status of priority) {
    const match = data.find((e) => e.status === status);
    if (match) return match;
  }
  return data[0];
});

/**
 * The current event's name for the site brand and the browser tab title.
 * null when there is no event or the query fails: callers fall back to the i18n title.
 * Shares getActiveEvent's per-request cache, so it adds no query.
 */
export async function getActiveEventName(): Promise<string | null> {
  try {
    return (await getActiveEvent())?.name.trim() || null;
  } catch {
    return null;
  }
}

/** The site-wide tab title: the current event's name, else the i18n fallback. */
export async function getSiteTitle(): Promise<string> {
  const [{ t }, eventName] = await Promise.all([getDictionary(), getActiveEventName()]);
  return eventName ?? t.meta.title;
}
