import "server-only";

/**
 * Minimal client for the public LRCLIB API (https://lrclib.net/docs).
 * No key required. Lyrics there are crowd-sourced and NOT licensed — using them
 * was an explicit decision by the organizers (2026-12-08).
 */
const BASE = "https://lrclib.net/api";
const HEADERS = {
  "User-Agent": "KaraokeNight/1.0 (community karaoke; https://karaoke-sepia-two.vercel.app)",
  Accept: "application/json",
};

import type { LrclibTrack } from "./match";
export type { LrclibCandidate, LrclibTrack } from "./match";
export { pickBest, toCandidate } from "./match";

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: HEADERS, cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function searchLrclib(title: string, artist: string, freeText?: string): Promise<LrclibTrack[]> {
  const byFields = freeText
    ? null
    : await getJson<LrclibTrack[]>(
        `${BASE}/search?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}`,
      );
  if (byFields?.length) return byFields;
  const q = freeText ?? `${artist} ${title}`;
  return (await getJson<LrclibTrack[]>(`${BASE}/search?q=${encodeURIComponent(q)}`)) ?? [];
}

export async function getLrclibById(id: number): Promise<LrclibTrack | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  return getJson<LrclibTrack>(`${BASE}/get/${id}`);
}

