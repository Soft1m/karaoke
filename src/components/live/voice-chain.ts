import { createNoiseGate } from "./noise-gate";

/** The performer's microphone settings, remembered in this browser. The sound check and the broadcast share them. */
export type MicSettings = { cleanup: boolean; gate: boolean; gateDb: number };
export const MIC_KEY = "karaoke.live.mic.v1";
export const MIC_DEFAULTS: MicSettings = { cleanup: true, gate: true, gateDb: -45 };

export const micConstraints = (cleanup: boolean) => ({ echoCancellation: cleanup, noiseSuppression: cleanup, autoGainControl: false });

export function loadMic(): MicSettings {
  try {
    const raw = window.localStorage.getItem(MIC_KEY);
    if (raw) return { ...MIC_DEFAULTS, ...(JSON.parse(raw) as Partial<MicSettings>) };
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
  return { output, meter, gate, micTrack: mic.getAudioTracks()[0] };
}

/** Peak level 0…1 of what an analyser hears right now. */
export function peakLevel(a: AnalyserNode, buf: Float32Array<ArrayBuffer>) {
  a.getFloatTimeDomainData(buf);
  let peak = 0;
  for (const v of buf) peak = Math.max(peak, Math.abs(v));
  return Math.min(1, peak);
}
