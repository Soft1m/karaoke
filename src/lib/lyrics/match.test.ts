import { describe, expect, it } from "vitest";
import { pickBest, type LrclibTrack } from "./match";

const track = (over: Partial<LrclibTrack>): LrclibTrack => ({
  id: 1,
  trackName: "Test Song",
  artistName: "Test Artist",
  albumName: null,
  duration: 200,
  instrumental: false,
  plainLyrics: "a",
  syncedLyrics: null,
  ...over,
});

describe("LRCLIB matching", () => {
  it("prefers synced lyrics over plain", () => {
    const best = pickBest([track({ id: 1 }), track({ id: 2, syncedLyrics: "[00:01.00]a" })], "Test Song", "Test Artist");
    expect(best?.id).toBe(2);
  });

  it("prefers the duration closest to the video", () => {
    const best = pickBest(
      [
        track({ id: 1, syncedLyrics: "x", duration: 240 }),
        track({ id: 2, syncedLyrics: "x", duration: 201 }),
      ],
      "Test Song",
      "Test Artist",
      200,
    );
    expect(best?.id).toBe(2);
  });

  it("prefers exact title/artist, ignoring case, accents and (Remastered) tags", () => {
    const best = pickBest(
      [
        track({ id: 1, syncedLyrics: "x", trackName: "Another Song", artistName: "Other" }),
        track({ id: 2, syncedLyrics: "x", trackName: "TEST SONG (Remastered 2011)", artistName: "Tést Artist" }),
      ],
      "Test song",
      "test artist",
    );
    expect(best?.id).toBe(2);
  });

  it("skips instrumentals and empty results", () => {
    expect(pickBest([track({ instrumental: true, syncedLyrics: "x" })], "a", "b")).toBeNull();
    expect(pickBest([track({ plainLyrics: null, syncedLyrics: null })], "a", "b")).toBeNull();
    expect(pickBest([], "a", "b")).toBeNull();
  });
});
