import { describe, expect, it } from "vitest";
import { NO_TIMING, linesStamp, parseOwnTiming } from "./lyrics";
import { countdownTo, findActiveLine, formatTime, lineProgress, parseLyrics, parseLrc, syncLevel, toLrc } from "./lyrics";

// Test fixtures use original placeholder text, not real song lyrics.
const LRC = `[ti:Test Song]
[ar:Nobody]
[00:05.00]First line here
[00:10.50]Second line here
[00:15.00][00:30.00]Chorus line repeats
[00:20.25]Fourth line`;

describe("LRC parsing", () => {
  it("parses timestamps, metadata and repeated lines in time order", () => {
    const lines = parseLrc(LRC);
    expect(lines.map((l) => l.text)).toEqual([
      "First line here",
      "Second line here",
      "Chorus line repeats",
      "Fourth line",
      "Chorus line repeats",
    ]);
    expect(lines[0].startMs).toBe(5000);
    expect(lines[1].startMs).toBe(10500);
    expect(lines[0].endMs).toBe(10500);
    expect(lines.at(-1)!.endMs).toBe(35000); // last line gets a default duration
    expect(syncLevel(lines)).toBe("line");
  });

  it("applies [offset:] (positive = earlier)", () => {
    const lines = parseLrc("[offset:+500]\n[00:05.00]A\n[00:06.00]B");
    expect(lines[0].startMs).toBe(4500);
  });

  it("parses word-level enhanced LRC", () => {
    const lines = parseLrc("[00:01.00]<00:01.00>One <00:01.50>two <00:02.00>three\n[00:03.00]<00:03.00>Next");
    expect(lines[0].text).toBe("One two three");
    expect(lines[0].words.map((w) => w.startMs)).toEqual([1000, 1500, 2000]);
    expect(lines[0].words[2].endMs).toBe(3000);
    expect(syncLevel(lines)).toBe("word");
  });

  it("auto-detects plain text and round-trips LRC", () => {
    const plain = parseLyrics("Hello\n\n  world  \n");
    expect(plain.map((l) => l.text)).toEqual(["Hello", "world"]);
    expect(syncLevel(plain)).toBe("none");
    const timed = parseLrc("[00:01.00]A\n[00:02.50]B");
    expect(parseLrc(toLrc(timed)).map((l) => l.startMs)).toEqual([1000, 2500]);
  });

  it("formats times", () => {
    expect(formatTime(83450)).toBe("01:23.45");
    expect(formatTime(-5)).toBe("00:00.00");
  });
});

describe("playback helpers", () => {
  const lines = parseLrc("[00:05.00]A line\n[00:10.00]B line\n[00:20.00]C line");

  it("finds the active line", () => {
    expect(findActiveLine(lines, 0)).toBe(-1);
    expect(findActiveLine(lines, 5000)).toBe(0);
    expect(findActiveLine(lines, 12000)).toBe(1);
    expect(findActiveLine(lines, 99000)).toBe(2);
  });

  it("computes line progress", () => {
    expect(lineProgress(lines[0], 5000)).toBe(0);
    expect(lineProgress(lines[0], 7500)).toBeCloseTo(0.5);
    expect(lineProgress(lines[0], 11000)).toBe(1);
  });

  it("shows a lead-in countdown before the first line", () => {
    expect(countdownTo(lines, 0)).toBeNull(); // 5 s away > 3 s
    expect(countdownTo(lines, 2500)).toBe(3);
    expect(countdownTo(lines, 4200)).toBe(1);
    expect(countdownTo(lines, 6000)).toBeNull(); // singing
  });

  it("ends long lines early so instrumental breaks get a countdown", () => {
    expect(lines[1].endMs).toBe(18000); // B starts at 10 s, C at 20 s, capped at 8 s
    expect(findActiveLine(lines, 18500)).toBe(1);
    expect(lineProgress(lines[1], 18500)).toBe(1);
    expect(countdownTo(lines, 17500)).toBeNull(); // still singing B
    expect(countdownTo(lines, 18500)).toBe(2);
  });
});

import { durationMatch, splitWords, syncTargetLine, wordFills } from "./lyrics";

describe("word fill and matching", () => {
  it("splits words with character ranges", () => {
    expect(splitWords("ab cd  e").map((w) => [w.text, w.from, w.to])).toEqual([
      ["ab ", 0, 3],
      ["cd  ", 3, 7],
      ["e", 7, 8],
    ]);
  });

  it("fills words left to right, so wrapped lines never light up the next row early", () => {
    expect(wordFills("ab cd", 0)).toEqual([0, 0]);
    expect(wordFills("ab cd", 0.6)).toEqual([1, 0]);
    const half = wordFills("ab cd", 0.8);
    expect(half[0]).toBe(1);
    expect(half[1]).toBeCloseTo(0.5);
    expect(wordFills("ab cd", 1)).toEqual([1, 1]);
  });

  it("compares recording lengths", () => {
    expect(durationMatch(200_000, 201_500)).toBe("same");
    expect(durationMatch(200_000, 208_000)).toBe("close");
    expect(durationMatch(200_000, 237_000)).toBe("different");
    expect(durationMatch(0, 237_000)).toBe("unknown");
  });

  it("targets the next line for sync", () => {
    const lines = parseLrc("[00:05.00]A\n[00:10.00]B\n[00:20.00]C");
    expect(syncTargetLine(lines, 0)).toBe(0);
    expect(syncTargetLine(lines, 6000)).toBe(1);
    expect(syncTargetLine(lines, 25000)).toBe(2);
  });
});

import { lyricsTime, toTrackTime, parseTimeInput, solveTiming } from "./lyrics";

describe("timing solver", () => {
  it("one anchor sets the offset and keeps the rate", () => {
    const r = solveTiming([{ trackMs: 12_000, lyricMs: 500 }]);
    expect(r).toEqual({ rate: 1, offsetMs: -11_500 });
    expect(lyricsTime(12_000, r.offsetMs, r.rate)).toBe(500);
  });

  it("two anchors fix steady drift (track 5% slower than the lyrics' recording)", () => {
    // lyrics lines at 10 s and 110 s; in this track they are heard at 12 s and 117 s
    const r = solveTiming([
      { trackMs: 12_000, lyricMs: 10_000 },
      { trackMs: 117_000, lyricMs: 110_000 },
    ]);
    expect(r.rate).toBeCloseTo(100 / 105, 4);
    expect(lyricsTime(12_000, r.offsetMs, r.rate)).toBeCloseTo(10_000, -1);
    expect(lyricsTime(117_000, r.offsetMs, r.rate)).toBeCloseTo(110_000, -1);
  });

  it("ignores anchors too close together and clamps extreme rates", () => {
    expect(solveTiming([{ trackMs: 1000, lyricMs: 0 }, { trackMs: 5000, lyricMs: 4000 }], 1).rate).toBe(1);
    expect(solveTiming([{ trackMs: 0, lyricMs: 0 }, { trackMs: 20_000, lyricMs: 60_000 }]).rate).toBe(1.25);
  });

  it("bakes offset and tempo into track time (inverse of lyricsTime)", () => {
    const lines = parseLrc("[00:10.00]One\n[00:20.00]Two\nNo time");
    const track = toTrackTime(lines, -5000, 0.5);
    expect(track.map((l) => l.startMs)).toEqual([30_000, 50_000, null]);
    expect(lyricsTime(track[1].startMs!, -5000, 0.5)).toBe(20_000);
    expect(track[0].endMs).toBe(38_000); // recalculated in track time (capped line length)
  });

  it("parses typed times", () => {
    expect(parseTimeInput("01:23.45")).toBe(83_450);
    expect(parseTimeInput("1:05")).toBe(65_000);
    expect(parseTimeInput("83,4")).toBe(83_400);
    expect(parseTimeInput("1:75")).toBeNull();
    expect(parseTimeInput("abc")).toBeNull();
  });
});

import { activeWordFills, START_FILL } from "./lyrics";

describe("fill at the start of a line", () => {
  const [line] = parseLrc("[00:05.00]alpha beta\n[00:09.00]gamma");

  it("lights the first word as soon as the line starts, so a pause there is visible", () => {
    expect(activeWordFills(line, 5000)).toEqual([START_FILL, 0]);
    expect(activeWordFills(line, 5001)).toEqual([START_FILL, 0]);
  });

  it("then follows the normal progress", () => {
    expect(activeWordFills(line, 7000)).toEqual(wordFills(line.text, 0.5));
    expect(activeWordFills(line, 9000)).toEqual([1, 1]);
  });

  it("waits for the first word when it starts after the line", () => {
    const [late] = parseLrc("[00:05.00]<00:06.00>alpha <00:07.00>beta");
    expect(activeWordFills(late, 5000)).toEqual([0, 0]);
    expect(activeWordFills(late, 6000)).toEqual([START_FILL, 0]);
  });
});

describe("the correction kept for the with-voice recording", () => {
  const line = (startMs: number) => ({ text: "x", startMs, endMs: null, words: [] });
  const stamp = linesStamp([line(1000), line(5000)]);

  it("is used only for the lines it was made for", () => {
    const raw = JSON.stringify({ offsetMs: 500, rate: 1, stamp });
    expect(parseOwnTiming(raw, stamp)).toEqual({ offsetMs: 500, rate: 1 });
    expect(parseOwnTiming(raw, linesStamp([line(2000), line(5000)]))).toEqual(NO_TIMING);
  });

  it("is none when missing or broken", () => {
    for (const raw of [null, "nonsense", "null", JSON.stringify({ offsetMs: "1", rate: 1, stamp }), JSON.stringify({ offsetMs: 1, rate: 9, stamp })])
      expect(parseOwnTiming(raw, stamp)).toEqual(NO_TIMING);
  });
});
