// Forced alignment of lyric lines to audio. Pure functions, used by the Web Worker and tests.
// Models (NVIDIA NeMo, CC-BY-4.0, ONNX exports from the sherpa-onnx project):
// Latin lyrics: stt_en_conformer_ctc_medium. Cyrillic lyrics: stt_multilingual_fastconformer_hybrid_large_pc.

export const SAMPLE_RATE = 16000;
export const FRAME_SEC = 0.04; // output step of the English model
export const FRAME_SEC_MULTI = 0.08; // and of the multilingual one
export const MULTI_PARTS = 4; // the multilingual model file is served in pieces
export const MULTI_BYTES = 132_445_134;
const N_FFT = 512;
const HOP = 160;
const WIN = 400;
const N_MELS = 80;

// --- log-mel features (same as NeMo "per_feature" preprocessing) ------------------------------
function melFilterbank() {
  const fSp = 200 / 3;
  const logStep = Math.log(6.4) / 27;
  const hzToMel = (f) => (f < 1000 ? f / fSp : 15 + Math.log(f / 1000) / logStep);
  const melToHz = (m) => (m < 15 ? m * fSp : 1000 * Math.exp(logStep * (m - 15)));
  const top = hzToMel(SAMPLE_RATE / 2);
  const pts = Array.from({ length: N_MELS + 2 }, (_, i) => melToHz((top * i) / (N_MELS + 1)));
  const bins = N_FFT / 2 + 1;
  return Array.from({ length: N_MELS }, (_, i) => {
    const [a, b, c] = [pts[i], pts[i + 1], pts[i + 2]];
    const taps = [];
    for (let k = 0; k < bins; k++) {
      const f = (k * SAMPLE_RATE) / N_FFT;
      const w = Math.max(0, Math.min((f - a) / (b - a), (c - f) / (c - b))) * (2 / (c - a));
      if (w > 0) taps.push([k, w]);
    }
    return taps;
  });
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const next = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = next;
      }
    }
  }
}

const MEL = melFilterbank();

/** 16 kHz mono samples -> { data: Float32Array(80 * frames), frames } laid out [mel][frame]. */
export function features(samples) {
  const n = samples.length;
  const emph = new Float32Array(n);
  if (n) emph[0] = samples[0];
  for (let i = 1; i < n; i++) emph[i] = samples[i] - 0.97 * samples[i - 1];
  const pad = N_FFT / 2;
  const padded = new Float32Array(n + 2 * pad);
  padded.set(emph, pad);
  for (let i = 1; i <= pad; i++) {
    padded[pad - i] = emph[i] ?? 0;
    padded[pad + n - 1 + i] = emph[n - 1 - i] ?? 0;
  }
  const window = new Float32Array(N_FFT);
  for (let i = 0; i < WIN; i++) window[(N_FFT - WIN) / 2 + i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1));

  const frames = 1 + Math.floor((padded.length - N_FFT) / HOP);
  const data = new Float32Array(N_MELS * frames);
  const re = new Float64Array(N_FFT);
  const im = new Float64Array(N_FFT);
  const power = new Float64Array(N_FFT / 2 + 1);
  for (let t = 0; t < frames; t++) {
    const start = t * HOP;
    for (let i = 0; i < N_FFT; i++) {
      re[i] = padded[start + i] * window[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k <= N_FFT / 2; k++) power[k] = re[k] * re[k] + im[k] * im[k];
    for (let m = 0; m < N_MELS; m++) {
      let sum = 0;
      for (const [k, w] of MEL[m]) sum += power[k] * w;
      data[m * frames + t] = Math.log(sum + 2 ** -24);
    }
  }
  for (let m = 0; m < N_MELS; m++) {
    const row = data.subarray(m * frames, (m + 1) * frames);
    let mean = 0;
    for (const v of row) mean += v;
    mean /= frames;
    let variance = 0;
    for (const v of row) variance += (v - mean) ** 2;
    const std = Math.sqrt(variance / Math.max(1, frames - 1)) + 1e-5;
    for (let t = 0; t < frames; t++) row[t] = (row[t] - mean) / std;
  }
  return { data, frames };
}

// --- text -> model tokens ---------------------------------------------------------------------
export function parseTokens(text) {
  const tokens = text.split("\n").filter(Boolean).map((l) => l.slice(0, l.lastIndexOf(" ")));
  const blank = tokens.length - 1;
  const ids = new Map();
  for (let i = 0; i < blank; i++) if (tokens[i] !== "<unk>") ids.set(tokens[i], i);
  return { ids, blank, size: tokens.length };
}

/** Which model reads these lyrics: "en" (Latin), "uk" or "ru" (Cyrillic). Null for other alphabets. */
export function lyricsLanguage(lines) {
  const cyrillic = lines.filter((l) => /[а-яёіїєґ]{2}/i.test(l)).length;
  const latin = lines.filter((l) => !/[а-яёіїєґ]{2}/i.test(l) && /[a-z]{2}/i.test(l)).length;
  if (cyrillic + latin < lines.length / 2 || !(cyrillic + latin)) return null;
  // One Cyrillic line in four is enough: the multilingual model reads the English lines too.
  if (cyrillic * 3 < latin) return "en";
  const text = lines.join(" ");
  return /[ыэъё]/i.test(text) && !/[іїєґ]/i.test(text) ? "ru" : "uk";
}

// The multilingual model has one block of 256 tokens per language, in this order.
const BLOCK = 256;
const BLOCKS = { be: 0, en: 2, ru: 5, uk: 6 };

/**
 * Vocabulary for Cyrillic lyrics. Lines are split into the pieces of their own language (plus English
 * for Latin words). Sung speech is often heard as a neighbouring language, or capitalised, so every
 * output of the model that spells the same piece is added up; punctuation counts as silence.
 */
export function multilingualVocab(text, language) {
  const tokens = text.split("\n").filter(Boolean).map((l) => l.slice(0, l.lastIndexOf(" ")));
  const block = (name) => tokens.slice(BLOCKS[name] * BLOCK, (BLOCKS[name] + 1) * BLOCK);
  const ids = new Map();
  for (const piece of [...block(language), ...block("en")]) {
    const key = piece.toLowerCase();
    if (/[a-zа-яёіїєґ'▁]/.test(key) && key !== "<unk>" && !ids.has(key)) ids.set(key, ids.size);
  }
  const blank = ids.size;
  const groups = new Int32Array(tokens.length).fill(-1);
  for (const name of Object.keys(BLOCKS)) {
    block(name).forEach((piece, i) => {
      const at = BLOCKS[name] * BLOCK + i;
      if (ids.has(piece.toLowerCase())) groups[at] = ids.get(piece.toLowerCase());
      else if (/^▁?[.,?!<>-]+$/.test(piece)) groups[at] = blank;
    });
  }
  groups[tokens.length - 1] = blank;
  const pattern = /[a-zа-яёіїєґ']+/g;
  return { ids, blank, size: blank + 1, groups, outputs: tokens.length, pattern, language };
}

/** Adds up the model outputs that stand for the same piece: [frames * outputs] -> [frames * vocab.size]. */
export function collapse(logprobs, vocab) {
  const frames = logprobs.length / vocab.outputs;
  const out = new Float32Array(frames * vocab.size);
  const sum = new Float64Array(vocab.size);
  for (let t = 0; t < frames; t++) {
    sum.fill(0);
    for (let v = 0; v < vocab.outputs; v++) if (vocab.groups[v] >= 0) sum[vocab.groups[v]] += Math.exp(logprobs[t * vocab.outputs + v]);
    for (let v = 0; v < vocab.size; v++) out[t * vocab.size + v] = Math.log(sum[v] + 1e-30);
  }
  return out;
}

export function encodeLine(line, vocab) {
  const out = [];
  let text = line.toLowerCase().replace(/[’‘ʼ`´]/g, "'");
  if (vocab.language === "ru") text = text.replace(/ё/g, "е");
  for (const word of text.match(vocab.pattern ?? /[a-z']+/g) ?? []) {
    let rest = "▁" + word;
    while (rest) {
      let n = rest.length;
      while (n > 0 && !vocab.ids.has(rest.slice(0, n))) n--;
      if (n) out.push(vocab.ids.get(rest.slice(0, n)));
      rest = rest.slice(n || 1);
    }
  }
  return out;
}

// --- recognition in overlapping chunks ---------------------------------------------------------
/** run(features) must return Float32Array of log-probs, [outFrames * vocabSize]. */
export async function logProbs(samples, vocabSize, run, onProgress, frameSec = FRAME_SEC) {
  const CHUNK = 30;
  const PAD = 4;
  const total = samples.length / SAMPLE_RATE;
  const parts = [];
  let count = 0;
  for (let t = 0; t < total - 0.02; t += CHUNK) {
    const a = Math.max(0, t - PAD);
    const b = Math.min(total, t + CHUNK + PAD);
    const out = await run(features(samples.subarray(Math.floor(a * SAMPLE_RATE), Math.floor(b * SAMPLE_RATE))));
    const from = Math.round((t - a) / frameSec);
    const len = Math.round((Math.min(total, t + CHUNK) - t) / frameSec);
    const part = out.slice(from * vocabSize, (from + len) * vocabSize);
    parts.push(part);
    count += part.length;
    onProgress?.(Math.min(1, (t + CHUNK) / total));
  }
  const data = new Float32Array(count);
  let at = 0;
  for (const p of parts) {
    data.set(p, at);
    at += p.length;
  }
  return { data, frames: count / vocabSize, frameSec };
}

// --- forced alignment (CTC Viterbi) ------------------------------------------------------------
const STAR = -2; // wildcard: speech that is not in the lyrics (skits, ad-libs)
const STRAY_LOGP = Math.log(0.3);
const STRAY_GAP = 1.5; // seconds

/**
 * For every line: the second it starts and where each of its words was heard (from/to are null for
 * tokens the model cannot read, such as digits). Null when the line has no alignable words at all.
 */
export function alignWords(lp, lines, vocab, starPenalty = 1) {
  const { data, frames: T, frameSec = FRAME_SEC } = lp;
  const V = vocab.size;
  const blank = vocab.blank;
  const labels = [blank];
  const owner = [-1];
  const word = [-1];
  const add = (l, o, w = -1) => {
    labels.push(l);
    owner.push(o);
    word.push(w);
  };
  const starBlock = () => {
    add(STAR, -1);
    add(blank, -1);
  };
  const tokens = lines.map((line) => line.match(/\S+\s*/g) ?? []);
  tokens.forEach((words, i) => {
    const coded = words.map((w) => encodeLine(w, vocab));
    if (!coded.some((ids) => ids.length)) return;
    starBlock();
    coded.forEach((ids, w) => {
      for (const id of ids) {
        add(id, i, w);
        add(blank, -1);
      }
    });
  });
  const result = lines.map(() => null);
  if (labels.length === 1 || !T) return result;
  starBlock();
  const S = labels.length;

  const optional = (l) => l === blank || l === STAR;
  const skip1 = new Uint8Array(S); // jump over one optional state
  const skip3 = new Uint8Array(S); // jump over an unused star block
  for (let s = 2; s < S; s++) skip1[s] = optional(labels[s - 1]) && (labels[s] !== labels[s - 2] || labels[s] < 0) ? 1 : 0;
  for (let s = 4; s < S; s++) skip3[s] = labels[s - 1] === blank && labels[s - 2] === STAR && labels[s - 3] === blank ? 1 : 0;

  let prev = new Float64Array(S).fill(-Infinity);
  let cur = new Float64Array(S);
  const back = new Uint8Array(T * S);
  const emission = (t, star, s) => (labels[s] === STAR ? star : data[t * V + labels[s]]);
  const starScore = (t) => {
    let max = -Infinity;
    for (let v = 0; v < blank; v++) if (data[t * V + v] > max) max = data[t * V + v];
    return Math.max(data[t * V + blank], max - starPenalty); // pauses inside a skit cost nothing extra
  };
  const star0 = starScore(0);
  for (let s = 0; s < Math.min(4, S); s++) prev[s] = emission(0, star0, s); // the first word may start at once

  for (let t = 1; t < T; t++) {
    const star = starScore(t);
    for (let s = 0; s < S; s++) {
      let best = prev[s];
      let step = 0;
      if (s >= 1 && prev[s - 1] > best) [best, step] = [prev[s - 1], 1];
      if (skip1[s] && prev[s - 2] > best) [best, step] = [prev[s - 2], 2];
      if (skip3[s] && prev[s - 4] > best) [best, step] = [prev[s - 4], 4];
      cur[s] = best + emission(t, star, s);
      back[t * S + s] = step;
    }
    [prev, cur] = [cur, prev];
  }

  // The path may end on the last blank, the final star or the token before them.
  let s = S - 1;
  for (const c of [S - 2, S - 3, S - 4]) if (c >= 0 && prev[c] > prev[s]) s = c;
  if (prev[s] === -Infinity) return result; // audio too short for this text
  const heard = lines.map(() => []); // tokens of each line, last to first
  let at = -1;
  for (let t = T - 1; t >= 0; t--) {
    const o = owner[s];
    if (o >= 0) {
      if (s !== at) heard[o].push({ word: word[s], from: t * frameSec, to: (t + 1) * frameSec, p: -Infinity });
      at = s;
      const token = heard[o].at(-1);
      token.from = t * frameSec;
      token.p = Math.max(token.p, data[t * V + labels[s]]);
    }
    s -= back[t * S + s];
  }
  return result.map((_, i) => {
    const line = heard[i].reverse();
    // Over music the first sound of a line can be "heard" seconds early (the multilingual model likes
    // the very first frame of a track): a weak or frame-zero token far ahead of the rest of its line
    // does not mark where the line starts.
    while (line.length > 1 && (line[0].p < STRAY_LOGP || line[0].from === 0) && line[1].from - line[0].to > STRAY_GAP) line.shift();
    if (!line.length) return null;
    const spans = tokens[i].map(() => null);
    for (const token of line) {
      const span = (spans[token.word] ??= { from: token.from });
      span.to = token.to;
    }
    return { start: line[0].from, words: tokens[i].map((text, w) => ({ text, from: spans[w]?.from ?? null, to: spans[w]?.to ?? null })) };
  });
}

/** Start second of every line, or null when the line has no alignable words. */
export function alignLines(lp, lines, vocab, starPenalty = 1) {
  return alignWords(lp, lines, vocab, starPenalty).map((r) => r?.start ?? null);
}

/** A pause shorter than this is singing that carries on; the highlight should not stop for it. */
const PAUSE_MS = 800;
/** The model marks where a word is recognised, not how long its last sound is held. */
const TAIL_MS = 400;

/**
 * Karaoke timings for lines starting at startsMs: each word fills while it is sung and the
 * highlight waits during pauses. A line whose start was moved away from what was heard keeps no
 * word timings, because the recognition of that line cannot be trusted.
 */
export function buildLines(heard, startsMs) {
  return startsMs.map((startMs, i) => {
    const line = heard[i];
    const plain = { startMs, endMs: null, words: [] };
    if (!line || Math.abs(startMs - line.start * 1000) > 300) return plain;
    // Unreadable tokens ride along with the neighbouring word.
    const words = [];
    let lead = "";
    for (const w of line.words) {
      if (w.from !== null) {
        words.push({ text: lead + w.text, from: w.from * 1000, to: w.to * 1000 });
        lead = "";
      } else if (words.length) words.at(-1).text += w.text;
      else lead += w.text;
    }
    const lineEnd = startsMs[i + 1] ?? Infinity;
    const starts = words.map((w, j) => Math.round(j ? Math.min(w.from, lineEnd) : startMs));
    const timed = words.map((w, j) => {
      const next = starts[j + 1] ?? lineEnd;
      const end = next - w.to < PAUSE_MS ? next : Math.min(w.to + TAIL_MS, next);
      return { text: w.text, startMs: starts[j], endMs: Math.round(Math.max(starts[j], end)) };
    });
    return { startMs, endMs: timed.at(-1).endMs, words: timed };
  });
}

/** Lines without recognisable words keep their original distance to the previous aligned line. */
export function fillGaps(times, originalMs) {
  const out = times.map((t) => (t === null ? null : Math.round(t * 1000)));
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== null) continue;
    const prev = i > 0 ? out[i - 1] : null;
    const next = out.slice(i + 1).find((v) => v !== null) ?? null;
    const a = originalMs[i];
    const b = i > 0 ? originalMs[i - 1] : null;
    let guess = prev === null ? Math.max(0, (next ?? 0) - 2000) : prev + (a !== null && b !== null ? Math.max(0, a - b) : 2000);
    if (next !== null) guess = Math.min(guess, next);
    out[i] = guess;
  }
  return out;
}

/**
 * Lyric files are usually right about the rhythm even when the whole file is shifted. A line that
 * disagrees with its neighbours' shift is more likely a recognition mistake, so move it back.
 * The first line is left alone: that is where lyric files are wrong on videos with an intro.
 */
export function correctOutliers(timesMs, originalMs, thresholdMs = 2000) {
  if (originalMs.some((v) => v === null)) return timesMs;
  const shift = timesMs.map((t, i) => t - originalMs[i]);
  const out = [...timesMs];
  for (let i = 1; i < out.length; i++) {
    const near = shift.slice(Math.max(1, i - 6), i + 7).sort((a, b) => a - b);
    const mid = near.length >> 1;
    const median = near.length % 2 ? near[mid] : (near[mid - 1] + near[mid]) / 2;
    if (Math.abs(shift[i] - median) <= thresholdMs) continue;
    const next = timesMs[i + 1] ?? Infinity;
    out[i] = Math.round(Math.max(out[i - 1], Math.min(originalMs[i] + median, next)));
  }
  return out;
}
