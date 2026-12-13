import { describe, expect, it } from "vitest";
import { looksLikeKaraoke, parseIsoDuration, sortByDuration } from "./match";

describe("YouTube helpers", () => {
  it("parses ISO 8601 durations", () => {
    expect(parseIsoDuration("PT3M20S")).toBe(200_000);
    expect(parseIsoDuration("PT1H2M3S")).toBe(3_723_000);
    expect(parseIsoDuration("PT45S")).toBe(45_000);
    expect(parseIsoDuration("P0D")).toBe(0);
    expect(parseIsoDuration("garbage")).toBe(0);
  });

  it("recognizes karaoke videos", () => {
    expect(looksLikeKaraoke("Some Song (Karaoke Version)", "Random")).toBe(true);
    expect(looksLikeKaraoke("Some Song", "Sing King")).toBe(true);
    expect(looksLikeKaraoke("Some Song - Instrumental with lyrics", "x")).toBe(true);
    expect(looksLikeKaraoke("Some Song (Official Video)", "Artist VEVO")).toBe(false);
    expect(looksLikeKaraoke("Some Song (Instrumental)", "x")).toBe(false);
  });

  it("sorts by closeness to the target length", () => {
    const v = [{ durationMs: 240_000 }, { durationMs: 201_000 }, { durationMs: 180_000 }];
    expect(sortByDuration(v, 200_000).map((x) => x.durationMs)).toEqual([201_000, 180_000, 240_000]);
    expect(sortByDuration(v, null)).toBe(v);
  });
});

import { pickOriginals } from "./match";

describe("original-release matching", () => {
  const v = (videoId: string, title: string, channel: string, durationMs: number) => ({
    videoId,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    title,
    channel,
    durationMs,
    thumbnail: null,
    hasLyrics: false,
  });

  it("keeps only same-length originals and prefers Topic / Official Audio", () => {
    const picked = pickOriginals(
      [
        v("a", "Song (Official Video)", "ArtistVEVO", 215_000), // intro → longer, dropped
        v("b", "Song", "Artist - Topic", 200_400),
        v("c", "Song (Karaoke Version)", "Sing King", 200_000), // karaoke, dropped
        v("d", "Song (Official Audio)", "Artist", 201_500),
        v("e", "Song (Live)", "Artist", 200_000), // live, dropped
      ],
      200_560,
    );
    expect(picked.map((x) => x.videoId)).toEqual(["b", "d"]);
  });

  it("returns nothing when no length matches", () => {
    expect(pickOriginals([v("a", "Song", "Artist - Topic", 180_000)], 200_000)).toEqual([]);
  });
});
