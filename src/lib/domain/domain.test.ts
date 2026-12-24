import { describe, expect, it } from "vitest";
import { detectSourcePlatform, getYouTubeVideoId, normalizeTrackUrl } from "./media";
import { parseProfile } from "./profile";
import { isRegistrationOpen } from "./event";
import { isDefaultDisplayName, safeNextPath } from "./auth";

describe("media", () => {
  it("normalizes valid http(s) urls and rejects others", () => {
    expect(normalizeTrackUrl(" https://youtu.be/abc ")).toBe("https://youtu.be/abc");
    expect(normalizeTrackUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeTrackUrl("ftp://x.com/a")).toBeNull();
    expect(normalizeTrackUrl("not a url")).toBeNull();
    expect(normalizeTrackUrl("http://localhost/x")).toBeNull();
  });

  it("detects platforms", () => {
    expect(detectSourcePlatform("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("youtube");
    expect(detectSourcePlatform("https://youtu.be/dQw4w9WgXcQ")).toBe("youtube");
    expect(detectSourcePlatform("https://music.youtube.com/watch?v=x")).toBe("youtube");
    expect(detectSourcePlatform("https://open.spotify.com/track/1")).toBe("spotify");
    expect(detectSourcePlatform("https://soundcloud.com/a/b")).toBe("soundcloud");
    expect(detectSourcePlatform("https://music.apple.com/us/album/x")).toBe("apple_music");
    expect(detectSourcePlatform("https://example.com/song.mp3")).toBe("other");
  });

  it("extracts YouTube ids", () => {
    expect(getYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10")).toBe("dQw4w9WgXcQ");
    expect(getYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(getYouTubeVideoId("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(getYouTubeVideoId("https://vimeo.com/1")).toBeNull();
  });
});

describe("profile validation", () => {
  const base = {
    display_name: "Ann",
    discord_nickname: "",
    twitch_nickname: "",
    avatar_url: "",
    contact_information: "",
    contact_is_public: false,
  };

  it("accepts a minimal profile and turns empty strings into null", () => {
    const r = parseProfile(base);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.discord_nickname).toBeNull();
  });

  it("rejects empty display name, long values and non-https avatars", () => {
    const r = parseProfile({ ...base, display_name: "  ", twitch_nickname: "x".repeat(65), avatar_url: "http://a.com/i.png" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.display_name).toBe("required");
      expect(r.errors.twitch_nickname).toBe("tooLong:64");
      expect(r.errors.avatar_url).toBe("invalidUrl");
    }
  });
});

describe("registration window", () => {
  const now = Date.parse("2027-01-05T12:00:00Z");
  const e = { status: "registration_open", registration_start: null, registration_end: null };
  it("needs the status and, when set, the dates", () => {
    expect(isRegistrationOpen(e, now)).toBe(true);
    expect(isRegistrationOpen({ ...e, status: "live" }, now)).toBe(false);
    expect(isRegistrationOpen({ ...e, registration_start: "2027-01-06T00:00:00Z" }, now)).toBe(false);
    expect(isRegistrationOpen({ ...e, registration_end: "2027-01-05T12:00:00Z" }, now)).toBe(false);
  });
});

describe("auth helpers", () => {
  it("recognizes generated display names", () => {
    expect(isDefaultDisplayName("Singer-3FA9C")).toBe(true);
    expect(isDefaultDisplayName("Singer Ann")).toBe(false);
  });

  it("blocks open redirects", () => {
    expect(safeNextPath("/me/profile")).toBe("/me/profile");
    expect(safeNextPath("//evil.com")).toBe("/");
    expect(safeNextPath("https://evil.com")).toBe("/");
    expect(safeNextPath("/\\evil.com")).toBe("/");
    expect(safeNextPath("/\t/evil.com")).toBe("/");
    expect(safeNextPath("/\n/evil.com")).toBe("/");
    expect(safeNextPath(undefined)).toBe("/");
  });
});
