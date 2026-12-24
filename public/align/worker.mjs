// Runs the speech model off the main thread. Nothing is uploaded: audio stays in this browser.
import * as ort from "/ort/ort.wasm.min.mjs";
import {
  MULTI_BYTES,
  MULTI_PARTS,
  FRAME_SEC,
  FRAME_SEC_MULTI,
  alignWords,
  buildLines,
  collapse,
  correctOutliers,
  fillGaps,
  logProbs,
  lyricsLanguage,
  multilingualVocab,
  parseTokens,
} from "./core.mjs";

ort.env.wasm.numThreads = 1; // multi-threading needs cross-origin isolation, which would break YouTube
ort.env.wasm.wasmPaths = "/ort/";

/** Downloads the model (one file or several parts) with progress over the whole size. */
async function download(urls, size, onProgress) {
  const chunks = [];
  let loaded = 0;
  for (const url of urls) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`model ${res.status}`);
    const total = size ?? (Number(res.headers.get("content-length")) || 68_000_000);
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.length;
      onProgress(Math.min(1, loaded / total));
    }
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

self.onmessage = async ({ data: { samples, lines, originalMs } }) => {
  try {
    const language = lyricsLanguage(lines);
    if (!language) throw new Error("unsupported alphabet");
    const multi = language !== "en";
    const tokens = await (await fetch(multi ? "/align/tokens-multi.txt" : "/align/tokens.txt")).text();
    const vocab = multi ? multilingualVocab(tokens, language) : parseTokens(tokens);
    const urls = multi ? Array.from({ length: MULTI_PARTS }, (_, i) => `/align/model/multi.${i}`) : ["/align/model/model.int8.onnx"];
    const model = await download(urls, multi ? MULTI_BYTES : null, (p) => self.postMessage({ type: "model", progress: p, language }));
    const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
    self.postMessage({ type: "listen", progress: 0 });
    const run = async ({ data, frames }) => {
      const out = await session.run({
        audio_signal: new ort.Tensor("float32", data, [1, 80, frames]),
        length: new ort.Tensor("int64", BigInt64Array.from([BigInt(frames)]), [1]),
      });
      return multi ? collapse(out.logprobs.data, vocab) : out.logprobs.data;
    };
    const frameSec = multi ? FRAME_SEC_MULTI : FRAME_SEC;
    const lp = await logProbs(samples, vocab.size, run, (p) => self.postMessage({ type: "listen", progress: p }), frameSec);
    const heard = alignWords(lp, lines, vocab);
    if (heard.every((t) => t === null)) throw new Error("no words matched");
    const starts = correctOutliers(fillGaps(heard.map((h) => h?.start ?? null), originalMs), originalMs);
    self.postMessage({ type: "done", lines: buildLines(heard, starts) });
  } catch (e) {
    self.postMessage({ type: "error", message: String(e?.message ?? e) });
  }
};
