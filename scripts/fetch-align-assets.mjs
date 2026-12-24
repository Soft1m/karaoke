// Puts the browser speech model and the ONNX runtime into public/ (both are git-ignored).
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { Readable } from "node:stream";
import bz2 from "unbzip2-stream";
import tar from "tar-stream";

mkdirSync("public/ort", { recursive: true });
for (const f of ["ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) {
  copyFileSync(`node_modules/onnxruntime-web/dist/${f}`, `public/ort/${f}`);
}

const URL_ =
  "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-ctc-en-conformer-medium.tar.bz2";
const SHA256 = "c6a9ebcdd25bd7a4609ab64e694ce91b7e2503f4a8c77df6daca405b2734df6a";
const OUT = "public/align/model/model.int8.onnx";
const sha = (buf) => createHash("sha256").update(buf).digest("hex");

if (existsSync(OUT) && sha(readFileSync(OUT)) === SHA256) process.exit(0);

console.log("Downloading the lyric alignment model…");
const res = await fetch(URL_);
if (!res.ok) throw new Error(`model download failed: ${res.status}`);
const extract = tar.extract();
Readable.fromWeb(res.body).pipe(bz2()).pipe(extract);
let model = null;
for await (const entry of extract) {
  const chunks = [];
  for await (const chunk of entry) chunks.push(chunk);
  if (entry.header.name.endsWith("/model.int8.onnx")) model = Buffer.concat(chunks);
}
if (!model || sha(model) !== SHA256) throw new Error("model checksum mismatch");
mkdirSync("public/align/model", { recursive: true });
writeFileSync(`${OUT}.tmp`, model);
renameSync(`${OUT}.tmp`, OUT);
console.log("Model ready.");
