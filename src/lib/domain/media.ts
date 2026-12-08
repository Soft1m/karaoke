/** Source platforms allowed by the performances.source_platform check constraint. */
export const SOURCE_PLATFORMS = ["youtube", "spotify", "soundcloud", "apple_music", "yandex", "other"] as const;
export type SourcePlatform = (typeof SOURCE_PLATFORMS)[number];

/** Returns a normalized URL for http(s) links, or null if the value is not a valid external URL. */
export function normalizeTrackUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value || value.length > 1000) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!url.hostname.includes(".")) return null;
  return url.toString();
}

export function detectSourcePlatform(rawUrl: string): SourcePlatform {
  let host: string;
  try {
    host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\.|^m\.|^music\./, "");
  } catch {
    return "other";
  }
  if (host === "youtube.com" || host === "youtu.be" || host.endsWith(".youtube.com")) return "youtube";
  if (host.endsWith("spotify.com")) return "spotify";
  if (host.endsWith("soundcloud.com")) return "soundcloud";
  if (host === "apple.com" || host.endsWith(".apple.com")) return "apple_music";
  if (host.includes("yandex.")) return "yandex";
  return "other";
}

/** Extracts the YouTube video id (used later by Karaoke Mode's player). */
export function getYouTubeVideoId(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^www\.|^m\.|^music\./, "");
    if (host === "youtu.be") return url.pathname.slice(1).split("/")[0] || null;
    if (host === "youtube.com" || host.endsWith(".youtube.com")) {
      if (url.pathname === "/watch") return url.searchParams.get("v");
      const m = url.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{6,})/);
      return m ? m[1] : null;
    }
  } catch {
    /* not a URL */
  }
  return null;
}
