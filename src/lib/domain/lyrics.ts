/**
 * Lyrics model + LRC import/export. Pure functions, no I/O — shared by the
 * karaoke player, the sync editor and server actions.
 *
 * Supported input:
 *  - plain text (one line per row, no timings)
 *  - LRC:            [01:23.45]Line text   (several timestamps per row = repeated line)
 *  - enhanced LRC:   [01:23.45]<01:23.45>Word <01:23.90>word …   (word-level timing)
 *  - [offset:+250]   global offset in ms (positive = lyrics earlier), per LRC spec
 */

export type LyricWord = { text: string; startMs: number; endMs: number | null };
export type LyricLine = { text: string; startMs: number | null; endMs: number | null; words: LyricWord[] };
export type SyncLevel = "none" | "line" | "word";

export const DEFAULT_LAST_LINE_MS = 5000;
/** A line without word timings is considered finished after this long (instrumental breaks). */
export const MAX_LINE_MS = 8000;
export const MAX_LINES = 400;
export const MAX_LINE_LENGTH = 300;

const LINE_TS = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const WORD_TS = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;
const META = /^\[(ar|ti|al|au|by|length|re|ve|offset|#):?([^\]]*)\]\s*$/i;

function toMs(min: string, sec: string, frac?: string): number {
  const f = frac ? Number(frac.padEnd(3, "0").slice(0, 3)) : 0;
  return Number(min) * 60_000 + Number(sec) * 1000 + f;
}

/** 83450 → "01:23.45" */
export function formatTime(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const m = Math.floor(safe / 60_000);
  const s = Math.floor((safe % 60_000) / 1000);
  const cs = Math.floor((safe % 1000) / 10);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

/** Fills endMs for lines (next line's start) and words (next word's start / line end). */
export function finalizeTimings(lines: LyricLine[]): LyricLine[] {
  return lines.map((line, i) => {
    const next = lines.slice(i + 1).find((l) => l.startMs !== null);
    const lastWord = line.words.at(-1)?.startMs;
    const cap = line.startMs === null ? 0 : Math.max(line.startMs + MAX_LINE_MS, (lastWord ?? 0) + 1500);
    let endMs =
      line.startMs === null ? null : Math.min(next?.startMs ?? line.startMs + DEFAULT_LAST_LINE_MS, cap);
    // Word-level data knows when the singing stops, which can be well before the next line.
    const sungEnd = line.words.at(-1)?.endMs;
    if (endMs !== null && line.startMs !== null && sungEnd != null) endMs = Math.min(endMs, Math.max(sungEnd, line.startMs));
    const words = line.words.map((w, j) => {
      const until = line.words[j + 1]?.startMs ?? endMs;
      return { ...w, endMs: w.endMs === null || until === null ? until : Math.min(w.endMs, until) };
    });
    return { ...line, endMs, words };
  });
}

/** Moves a line in time (offset/tempo, a manual correction) and takes its word timings along. */
export function retimeLine(line: LyricLine, to: (ms: number) => number): LyricLine {
  const at = (ms: number) => Math.max(0, Math.round(to(ms)));
  return {
    ...line,
    startMs: line.startMs === null ? null : at(line.startMs),
    endMs: line.endMs === null ? null : at(line.endMs),
    words: line.words.map((w) => ({ ...w, startMs: at(w.startMs), endMs: w.endMs === null ? null : at(w.endMs) })),
  };
}

export function parsePlainText(input: string): LyricLine[] {
  return input
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim().slice(0, MAX_LINE_LENGTH))
    .filter((l) => l.length > 0)
    .slice(0, MAX_LINES)
    .map((text) => ({ text, startMs: null, endMs: null, words: [] }));
}

export function looksLikeLrc(input: string): boolean {
  return /^\s*\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/m.test(input);
}

export function parseLrc(input: string): LyricLine[] {
  let offset = 0;
  const out: LyricLine[] = [];

  for (const raw of input.replace(/\r/g, "").split("\n")) {
    const row = raw.trim();
    if (!row) continue;
    const meta = row.match(META);
    if (meta) {
      if (meta[1].toLowerCase() === "offset") offset = Number(meta[2]) || 0;
      continue;
    }

    const stamps: number[] = [];
    LINE_TS.lastIndex = 0;
    let m: RegExpExecArray | null;
    let rest = row;
    while ((m = LINE_TS.exec(row)) && m.index === row.length - rest.length) {
      stamps.push(toMs(m[1], m[2], m[3]));
      rest = row.slice(LINE_TS.lastIndex);
    }

    // Word-level timing inside the text
    const words: LyricWord[] = [];
    WORD_TS.lastIndex = 0;
    const parts = rest.split(WORD_TS);
    // split with 3 capture groups → [text, min, sec, frac, text, …]
    if (parts.length > 1) {
      for (let i = 1; i < parts.length; i += 4) {
        const text = (parts[i + 3] ?? "").replace(/\s+/g, " ");
        if (text.trim()) words.push({ text, startMs: toMs(parts[i], parts[i + 1], parts[i + 2]), endMs: null });
      }
    }
    const text = (parts.length > 1 ? words.map((w) => w.text).join("") : rest).replace(/\s+/g, " ").trim();
    if (!text) continue;

    if (stamps.length === 0) {
      out.push({ text: text.slice(0, MAX_LINE_LENGTH), startMs: null, endMs: null, words: [] });
    } else {
      for (const s of stamps) {
        out.push({
          text: text.slice(0, MAX_LINE_LENGTH),
          startMs: Math.max(0, s - offset),
          endMs: null,
          words: words.map((w) => ({ ...w, text: w.text, startMs: Math.max(0, w.startMs - offset + (s - stamps[0])) })),
        });
      }
    }
  }

  const timed = out.filter((l) => l.startMs !== null).sort((a, b) => a.startMs! - b.startMs!);
  const untimed = out.filter((l) => l.startMs === null);
  return finalizeTimings([...timed, ...untimed].slice(0, MAX_LINES));
}

/** Text or LRC → lines (auto-detect). */
export function parseLyrics(input: string): LyricLine[] {
  return looksLikeLrc(input) ? parseLrc(input) : parsePlainText(input);
}

export function toLrc(lines: LyricLine[]): string {
  return lines
    .map((l) => {
      if (l.startMs === null) return l.text;
      const body = l.words.length ? l.words.map((w) => `<${formatTime(w.startMs)}>${w.text}`).join("") : l.text;
      return `[${formatTime(l.startMs)}]${body}`;
    })
    .join("\n");
}

export function syncLevel(lines: LyricLine[]): SyncLevel {
  if (lines.length === 0 || lines.some((l) => l.startMs === null)) return "none";
  return lines.every((l) => l.words.length > 0) ? "word" : "line";
}

/** Index of the line being sung at `ms` (last line whose start ≤ ms), or -1 before the first line. */
export function findActiveLine(lines: LyricLine[], ms: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = lines[mid].startMs;
    if (s !== null && s <= ms) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/** 0..1 progress through a line (word-level if available, otherwise linear over the line duration). */
export function lineProgress(line: LyricLine, ms: number): number {
  if (line.startMs === null || line.endMs === null) return 0;
  if (ms <= line.startMs) return 0;
  if (ms >= line.endMs) return 1;
  if (line.words.length) {
    const total = line.text.length || 1;
    let done = 0;
    for (const w of line.words) {
      const end = w.endMs ?? line.endMs;
      if (ms >= end) done += w.text.length;
      else if (ms > w.startMs) {
        done += w.text.length * ((ms - w.startMs) / Math.max(1, end - w.startMs));
        break;
      } else break;
    }
    return Math.min(1, done / total);
  }
  return (ms - line.startMs) / Math.max(1, line.endMs - line.startMs);
}

/** Lead-in countdown: whole seconds until the next line starts, when it's ≤ maxSeconds away and there's a gap. */
export function countdownTo(lines: LyricLine[], ms: number, maxSeconds = 3): number | null {
  const idx = findActiveLine(lines, ms);
  const current = idx >= 0 ? lines[idx] : null;
  const next = lines[idx + 1];
  if (!next || next.startMs === null) return null;
  const inGap = !current || (current.endMs !== null && ms >= current.endMs);
  const remaining = next.startMs - ms;
  if (!inGap || remaining <= 0 || remaining > maxSeconds * 1000) return null;
  return Math.ceil(remaining / 1000);
}

/** Words of a line with their character ranges (spaces stay attached to the preceding word). */
export function splitWords(text: string): { text: string; from: number; to: number }[] {
  const out: { text: string; from: number; to: number }[] = [];
  const re = /\S+\s*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push({ text: m[0], from: m.index, to: m.index + m[0].length });
  return out;
}

/** 0..1 fill for each word, given the line's 0..1 progress (character-proportional). */
export function wordFills(text: string, progress: number): number[] {
  const words = splitWords(text);
  const total = text.length || 1;
  const done = progress * total;
  return words.map((w) => (done >= w.to ? 1 : done <= w.from ? 0 : (done - w.from) / (w.to - w.from)));
}

/** Share of the first word lit the moment it starts: 0% looks like nothing happened, e.g. when paused there. */
export const START_FILL = 0.15;

/** Word fills of the line being sung at `ms`. */
export function activeWordFills(line: LyricLine, ms: number): number[] {
  const fills = wordFills(line.text, lineProgress(line, ms));
  const start = line.words[0]?.startMs ?? line.startMs;
  if (fills.length && start !== null && ms >= start) fills[0] = Math.max(fills[0], START_FILL);
  return fills;
}

export type DurationMatch = "same" | "close" | "different" | "unknown";

/** Lyrics are timed for one specific recording: compare its length with the video's. */
export function durationMatch(videoMs: number | null | undefined, lyricsMs: number | null | undefined): DurationMatch {
  if (!videoMs || !lyricsMs) return "unknown";
  const diff = Math.abs(videoMs - lyricsMs);
  if (diff <= 3000) return "same";
  if (diff <= 10000) return "close";
  return "different";
}

/** Line the "sync now" button aligns: the one after the line currently shown (or the first). */
export function syncTargetLine(lines: LyricLine[], displayMs: number): number {
  const idx = findActiveLine(lines, displayMs);
  for (let i = idx + 1; i < lines.length; i++) if (lines[i].startMs !== null) return i;
  return idx >= 0 ? idx : -1;
}

/** Lyrics time for a track position: lyrics = rate × track + offset. */
export function lyricsTime(trackMs: number, offsetMs: number, rate = 1): number {
  return rate * trackMs + offsetMs;
}

/**
 * Lines with their times moved from lyric time to track time: the saved offset and tempo are baked in. The editors
 * work in track time, and saving from them resets offset/tempo to 0/1. Word timings move along with their lines.
 */
export function toTrackTime(lines: LyricLine[], offsetMs: number, rate = 1): LyricLine[] {
  return finalizeTimings(
    lines.map((l) => retimeLine(l, (ms) => (ms - offsetMs) / (rate || 1))),
  );
}

export type SyncAnchor = { trackMs: number; lyricMs: number };
export const MIN_RATE = 0.8;
export const MAX_RATE = 1.25;
/** Two anchors must be at least this far apart to estimate tempo reliably. */
export const MIN_ANCHOR_GAP_MS = 10_000;

/**
 * One anchor → keep the rate, solve the offset.
 * Two anchors far enough apart → solve both rate and offset (fixes steady drift).
 */
export function solveTiming(anchors: SyncAnchor[], currentRate = 1): { offsetMs: number; rate: number } {
  const last = anchors.at(-1);
  if (!last) return { offsetMs: 0, rate: currentRate };
  const first = anchors[0];
  const dt = last.trackMs - first.trackMs;
  const dl = last.lyricMs - first.lyricMs;
  if (anchors.length >= 2 && Math.abs(dt) >= MIN_ANCHOR_GAP_MS && dl > 0) {
    const rate = Math.min(MAX_RATE, Math.max(MIN_RATE, dl / dt));
    return { rate, offsetMs: Math.round(last.lyricMs - rate * last.trackMs) };
  }
  return { rate: currentRate, offsetMs: Math.round(last.lyricMs - currentRate * last.trackMs) };
}

export type Timing = { offsetMs: number; rate: number };
export const NO_TIMING: Timing = { offsetMs: 0, rate: 1 };

/** Tells one set of timed lines from another, so a correction made for old lines is never applied to new ones. */
export const linesStamp = (lines: LyricLine[] | null) =>
  lines?.length ? `${lines.length}:${lines[0].startMs}:${lines[lines.length - 1].startMs}` : "";

/** A correction saved in the browser for the "with voice" recording; none when it was made for other lines or is broken. */
export function parseOwnTiming(raw: string | null, stamp: string): Timing {
  try {
    const v = JSON.parse(raw ?? "null") as (Timing & { stamp?: string }) | null;
    if (v && v.stamp === stamp && Number.isFinite(v.offsetMs) && Number.isFinite(v.rate) && v.rate >= MIN_RATE && v.rate <= MAX_RATE)
      return { offsetMs: v.offsetMs, rate: v.rate };
  } catch {
    /* broken value */
  }
  return NO_TIMING;
}

/** "01:23.45" / "1:23.4" / "83.45" → ms; null if invalid. */
export function parseTimeInput(value: string): number | null {
  const v = value.trim();
  let m = v.match(/^(\d{1,3}):(\d{1,2})(?:[.,](\d{1,3}))?$/);
  if (m) {
    const sec = Number(m[2]);
    if (sec >= 60) return null;
    return Number(m[1]) * 60_000 + sec * 1000 + Number((m[3] ?? "0").padEnd(3, "0").slice(0, 3));
  }
  m = v.match(/^(\d{1,4})(?:[.,](\d{1,3}))?$/);
  if (m) return Number(m[1]) * 1000 + Number((m[2] ?? "0").padEnd(3, "0").slice(0, 3));
  return null;
}
