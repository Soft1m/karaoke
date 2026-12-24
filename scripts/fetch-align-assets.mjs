// Puts the browser speech models and the ONNX runtime into public/ (all git-ignored).
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { Readable } from "node:stream";
import bz2 from "unbzip2-stream";
import tar from "tar-stream";
import { MULTI_PARTS } from "../public/align/core.mjs";

mkdirSync("public/ort", { recursive: true });
for (const f of ["ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) {
  copyFileSync(`node_modules/onnxruntime-web/dist/${f}`, `public/ort/${f}`);
}

const RELEASE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models";
const DIR = "public/align/model";
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const has = (files, hash) => files.every((f) => existsSync(f)) && sha(Buffer.concat(files.map((f) => readFileSync(f)))) === hash;

/** Files of a .tar.bz2 release, picked by name. */
async function unpack(archive, names) {
  const res = await fetch(`${RELEASE}/${archive}`);
  if (!res.ok) throw new Error(`model download failed: ${res.status}`);
  const extract = tar.extract();
  Readable.fromWeb(res.body).pipe(bz2()).pipe(extract);
  const found = {};
  for await (const entry of extract) {
    const chunks = [];
    for await (const chunk of entry) chunks.push(chunk);
    const name = names.find((n) => entry.header.name.endsWith(`/${n}`));
    if (name) found[name] = Buffer.concat(chunks);
  }
  return found;
}

function write(path, buf) {
  writeFileSync(`${path}.tmp`, buf);
  renameSync(`${path}.tmp`, path);
}

mkdirSync(DIR, { recursive: true });

// English (Latin lyrics)
const EN_SHA = "c6a9ebcdd25bd7a4609ab64e694ce91b7e2503f4a8c77df6daca405b2734df6a";
if (!has([`${DIR}/model.int8.onnx`], EN_SHA)) {
  console.log("Downloading the English lyric alignment model…");
  const { "model.int8.onnx": model } = await unpack("sherpa-onnx-nemo-ctc-en-conformer-medium.tar.bz2", ["model.int8.onnx"]);
  if (!model || sha(model) !== EN_SHA) throw new Error("model checksum mismatch");
  write(`${DIR}/model.int8.onnx`, model);
}

// Multilingual (Cyrillic lyrics): 132 MB, served in parts to stay well under static file limits.
const MULTI_SHA = "e3ea888bcc90cafdeeedeea26f6e8ca2186d8af7939236e0eb246206f5098c00";
const parts = Array.from({ length: MULTI_PARTS }, (_, i) => `${DIR}/multi.${i}`);
if (!has(parts, MULTI_SHA) || !existsSync("public/align/tokens-multi.txt")) {
  console.log("Downloading the multilingual lyric alignment model…");
  const files = await unpack("sherpa-onnx-nemo-fast-conformer-ctc-be-de-en-es-fr-hr-it-pl-ru-uk-20k-int8.tar.bz2", [
    "model.int8.onnx",
    "tokens.txt",
  ]);
  const model = files["model.int8.onnx"];
  if (!model || !files["tokens.txt"] || sha(model) !== MULTI_SHA) throw new Error("model checksum mismatch");
  const size = Math.ceil(model.length / MULTI_PARTS);
  parts.forEach((path, i) => write(path, model.subarray(i * size, (i + 1) * size)));
  write("public/align/tokens-multi.txt", files["tokens.txt"]);
}
console.log("Models ready.");
