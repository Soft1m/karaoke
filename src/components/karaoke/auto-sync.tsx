"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { format } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { finalizeTimings, type LyricLine } from "@/lib/domain/lyrics";
import { saveManualLyrics } from "@/app/karaoke/[id]/actions";

const MAX_BYTES = 40 * 1024 * 1024;
const MAX_SECONDS = 600;
type State =
  | { step: "idle" }
  | { step: "read" | "model" | "listen" | "save"; progress: number }
  | { step: "done"; seconds: number; first: string; lengthDiffers: boolean }
  | { step: "error"; message: string };

/** Decodes any audio file the browser understands into 16 kHz mono. */
async function decode(file: File): Promise<Float32Array> {
  const ctx = new AudioContext();
  try {
    const audio = await ctx.decodeAudioData(await file.arrayBuffer());
    if (audio.duration > MAX_SECONDS) throw new Error("too long");
    const offline = new OfflineAudioContext(1, Math.ceil(audio.duration * 16000), 16000);
    const source = offline.createBufferSource();
    source.buffer = audio;
    source.connect(offline.destination);
    source.start();
    return (await offline.startRendering()).getChannelData(0).slice();
  } finally {
    void ctx.close();
  }
}

/**
 * "Fit the lyrics to my track": listens to the chosen file in the browser (the file is not
 * uploaded), moves every line to where it is sung and saves the new timings.
 */
export function AutoSync({
  performanceId,
  lines,
  videoDurationMs,
  t,
  onApplied,
}: {
  performanceId: string;
  /** Current lines, with timings in the track's own time (offset and tempo already applied). */
  lines: LyricLine[];
  videoDurationMs: number;
  t: Dictionary["autoSync"];
  onApplied: (lines: LyricLine[]) => void;
}) {
  const [state, setState] = useState<State>({ step: "idle" });
  const [previous, setPrevious] = useState<LyricLine[] | null>(null);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  const busy = state.step === "read" || state.step === "model" || state.step === "listen" || state.step === "save";

  const save = async (next: LyricLine[]) => {
    const r = await saveManualLyrics(performanceId, next);
    if (!r.ok) throw new Error(t.saveFailed);
    onApplied(finalizeTimings(next));
  };

  const run = async (file: File) => {
    // The models read Latin and Cyrillic: refuse other alphabets early instead of producing nonsense.
    const readable = lines.filter((l) => /[a-zа-яёіїєґ]{2}/i.test(l.text)).length;
    if (readable < lines.length / 2) return setState({ step: "error", message: t.unreadable });
    if (file.size > MAX_BYTES) return setState({ step: "error", message: t.tooBig });
    try {
      setState({ step: "read", progress: 0 });
      const samples = await decode(file);
      const seconds = samples.length / 16000;
      setState({ step: "model", progress: 0 });
      const w = new Worker("/align/worker.mjs", { type: "module" });
      worker.current?.terminate();
      worker.current = w;
      const heard = await new Promise<Pick<LyricLine, "startMs" | "endMs" | "words">[]>((resolve, reject) => {
        w.onmessage = ({ data }) => {
          if (data.type === "done") resolve(data.lines);
          else if (data.type === "error") reject(new Error(data.message));
          else setState({ step: data.type, progress: data.progress });
        };
        w.onerror = (e) => reject(new Error(e.message || "worker"));
        w.postMessage({ samples, lines: lines.map((l) => l.text), originalMs: lines.map((l) => l.startMs) }, [samples.buffer]);
      });
      w.terminate();
      setState({ step: "save", progress: 1 });
      const next = lines.map((l, i) => ({ ...l, ...heard[i] }));
      const firstMs = heard[0].startMs ?? 0;
      await save(next);
      setPrevious(lines);
      setState({
        step: "done",
        seconds: Math.round(seconds),
        first: `${Math.floor(firstMs / 60000)}:${String(Math.floor(firstMs / 1000) % 60).padStart(2, "0")}`,
        lengthDiffers: videoDurationMs > 0 && Math.abs(videoDurationMs / 1000 - seconds) > 3,
      });
    } catch (e) {
      worker.current?.terminate();
      setState({ step: "error", message: `${t.failed} (${e instanceof Error ? e.message : String(e)})` });
    }
  };

  return (
    <div className="space-y-3">
      <h2 id="drawer-autosync" className="drawer-title">
        {t.title}
      </h2>
      <p className="drawer-hint">{t.hint}</p>
      <label className="block">
        <span className="sr-only">{t.choose}</span>
        <input
          type="file"
          accept="audio/*,.mp3,.m4a,.wav,.ogg"
          disabled={busy}
          className="block w-full text-xs file:mr-2 file:h-9 file:cursor-pointer file:rounded-md file:border-0 file:bg-accent file:px-3 file:text-sm file:font-semibold file:text-inverse disabled:opacity-50"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void run(file);
          }}
        />
      </label>
      <div role="status" className="text-xs">
        {busy && (
          <>
            <p>
              {state.step === "model" && /[а-яёіїєґ]{2}/i.test(lines.map((l) => l.text).join(" ")) ? t.modelCyrillic : t[state.step]} {(state.step === "model" || state.step === "listen") && `${Math.round(state.progress * 100)}%`}
            </p>
            <progress className="w-full" max={1} value={state.step === "model" || state.step === "listen" ? state.progress : undefined} />
          </>
        )}
        {state.step === "done" && <p className="text-success">{format(t.done, { first: state.first })}</p>}
        {state.step === "done" && state.lengthDiffers && <p className="text-warning">{t.lengthDiffers}</p>}
        {state.step === "error" && <p className="text-danger">{state.message}</p>}
      </div>
      {previous && !busy && (
        <Button
          size="sm"
          variant="ghost"
          onClick={async () => {
            try {
              await save(previous);
              setPrevious(null);
              setState({ step: "idle" });
            } catch {
              setState({ step: "error", message: t.saveFailed });
            }
          }}
        >
          {t.undo}
        </Button>
      )}
    </div>
  );
}
