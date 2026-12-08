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
