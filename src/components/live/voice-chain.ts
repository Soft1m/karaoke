import { createNoiseGate } from "./noise-gate";

/**
 * Noise suppression on the performer's microphone, like Discord:
 * off · standard (the browser's own filter) · krisp (LiveKit's Krisp filter, only on air: it needs the LiveKit room).
 */
export type NoiseMode = "off" | "standard" | "krisp";
export const NOISE_MODES: readonly NoiseMode[] = ["off", "standard", "krisp"];

/** The performer's microphone settings, remembered in this browser. The sound check and the broadcast share them. */
export type MicSettings = { noise: NoiseMode; gate: boolean; gateDb: number };
export const MIC_KEY = "karaoke.live.mic.v1";
export const MIC_DEFAULTS: MicSettings = { noise: "standard", gate: true, gateDb: -45 };

/**
 * What the browser does to the microphone in each mode. Krisp removes the noise itself, so the browser's
 * noise suppression is off under it (the mic is opened that way before the filter attaches); echo cancellation stays.
 */
export const micConstraints = (noise: NoiseMode) => ({
  echoCancellation: noise !== "off",
  noiseSuppression: noise === "standard",
  autoGainControl: false,
});

/**
 * The mic for the sound check. While singers hear themselves (on headphones), echo cancellation is off: it treats
 * their own voice coming back as an echo and removes it, which makes them sound far quieter than on air.
 */
export const checkConstraints = (noise: NoiseMode, hearingMyself: boolean) => ({
  ...micConstraints(noise),
  ...(hearingMyself ? { echoCancellation: false } : {}),
});

/** The browser-side mode where Krisp can't run (yet): until it is ready on air, and in the sound check. */
export const withoutKrisp = (noise: NoiseMode): NoiseMode => (noise === "krisp" ? "standard" : noise);

/**
 * Reads saved settings. The first version saved `cleanup: boolean` (browser noise + echo suppression on/off):
 * false becomes "off", true or missing becomes "standard".
 */
export function parseMic(raw: string | null): MicSettings {
  if (!raw) return MIC_DEFAULTS;
  try {
    const saved = JSON.parse(raw) as Partial<MicSettings> & { cleanup?: unknown };
    if (!saved || typeof saved !== "object") return MIC_DEFAULTS;
    const noise: NoiseMode = NOISE_MODES.includes(saved.noise as NoiseMode) ? (saved.noise as NoiseMode) : saved.cleanup === false ? "off" : "standard";
    return {
      noise,
      gate: typeof saved.gate === "boolean" ? saved.gate : MIC_DEFAULTS.gate,
      gateDb: typeof saved.gateDb === "number" && Number.isFinite(saved.gateDb) ? saved.gateDb : MIC_DEFAULTS.gateDb,
    };
  } catch {
    return MIC_DEFAULTS;
  }
}

export function loadMic(): MicSettings {
  try {
    return parseMic(window.localStorage.getItem(MIC_KEY));
  } catch {
    /* storage unavailable */
  }
  return MIC_DEFAULTS;
}

export function saveMic(ms: MicSettings) {
  try {
    window.localStorage.setItem(MIC_KEY, JSON.stringify(ms));
  } catch {
    /* storage unavailable */
  }
}

export function limiter(ctx: AudioContext) {
  const l = ctx.createDynamicsCompressor();
  l.threshold.value = -2;
  l.knee.value = 0;
  l.ratio.value = 20;
  l.attack.value = 0.002;
  l.release.value = 0.1;
  return l;
}

/**
 * The voice processing that goes on air, in one place so the sound check sounds exactly like the broadcast:
 * mic → mono → noise gate → gentle compressor → fixed makeup → limiter. `output` is the processed voice;
 * connect it to wherever it should go (the broadcast track, the headphones, a recorder) and to `meter`.
 * `useInput(track)` feeds the chain from another track (Krisp's cleaned microphone) instead of the raw mic,
 * so Krisp works before the gate and compressor; `useInput(null)` goes back to the raw mic.
 */
export async function buildVoiceChain(ctx: AudioContext, mic: MediaStream, ms: MicSettings, onGate: (open: boolean) => void) {
  const micMono = ctx.createGain();
  micMono.channelCount = 1;
  micMono.channelCountMode = "explicit";
  micMono.channelInterpretation = "speakers";
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -24;
  comp.knee.value = 10;
  comp.ratio.value = 3;
  comp.attack.value = 0.005;
  comp.release.value = 0.2;
  const makeup = ctx.createGain();
  makeup.gain.value = 2;
  const gate = await createNoiseGate(ctx, ms.gateDb, onGate);
  gate.setEnabled(ms.gate);
  const output = limiter(ctx);
  const meter = ctx.createAnalyser();
  const source = ctx.createMediaStreamSource(mic);
  source.connect(micMono).connect(gate.node).connect(comp).connect(makeup).connect(output);
  output.connect(meter);
  let input: AudioNode = source;
  const useInput = (track: MediaStreamTrack | null) => {
    input.disconnect();
    input = track ? ctx.createMediaStreamSource(new MediaStream([track])) : source;
    input.connect(micMono);
  };
  return { output, meter, gate, useInput, micTrack: mic.getAudioTracks()[0] };
}

/** Peak level 0…1 of what an analyser hears right now. */
export function peakLevel(a: AnalyserNode, buf: Float32Array<ArrayBuffer>) {
  a.getFloatTimeDomainData(buf);
  let peak = 0;
  for (const v of buf) peak = Math.max(peak, Math.abs(v));
  return Math.min(1, peak);
}
