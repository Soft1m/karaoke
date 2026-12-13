/**
 * Noise gate as an AudioWorklet: lets the microphone through only while the singer is actually
 * singing, so room noise and other people's voices don't go on air between phrases.
 * Envelope follower → open above the threshold → hold → smooth release.
 */
const PROCESSOR = `
class NoiseGate extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: "threshold", defaultValue: -45, minValue: -80, maxValue: 0 },
      { name: "enabled", defaultValue: 1, minValue: 0, maxValue: 1 },
    ];
  }
  constructor() {
    super();
    this.env = 0;
    this.gain = 0;
    this.hold = 0;
    this.attack = 1 - Math.exp(-1 / (0.004 * sampleRate));
    this.release = 1 - Math.exp(-1 / (0.15 * sampleRate));
    this.envUp = 1 - Math.exp(-1 / (0.002 * sampleRate));
    this.envDown = 1 - Math.exp(-1 / (0.06 * sampleRate));
    this.holdSamples = Math.round(0.2 * sampleRate);
    this.frames = 0;
  }
  process(inputs, outputs, params) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || input.length === 0) return true;
    const enabled = params.enabled[0] >= 0.5;
    const thr = Math.pow(10, params.threshold[0] / 20);
    const n = input[0].length;
    for (let i = 0; i < n; i++) {
      let peak = 0;
      for (let c = 0; c < input.length; c++) peak = Math.max(peak, Math.abs(input[c][i]));
      this.env += (peak > this.env ? this.envUp : this.envDown) * (peak - this.env);
      let target;
      if (!enabled || this.env >= thr) { target = 1; this.hold = this.holdSamples; }
      else if (this.hold > 0) { target = 1; this.hold--; }
      else target = 0;
      this.gain += (target > this.gain ? this.attack : this.release) * (target - this.gain);
      for (let c = 0; c < output.length; c++) output[c][i] = (input[c] ? input[c][i] : input[0][i]) * this.gain;
    }
    if (++this.frames % 8 === 0) this.port.postMessage(this.gain > 0.5);
    return true;
  }
}
registerProcessor("noise-gate", NoiseGate);
`;

export async function createNoiseGate(ctx: AudioContext, thresholdDb: number, onOpen?: (open: boolean) => void) {
  const url = URL.createObjectURL(new Blob([PROCESSOR], { type: "application/javascript" }));
  try {
    await ctx.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const node = new AudioWorkletNode(ctx, "noise-gate", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
  node.parameters.get("threshold")!.value = thresholdDb;
  if (onOpen) node.port.onmessage = (e) => onOpen(!!e.data);
  return {
    node,
    setThreshold: (db: number) => node.parameters.get("threshold")!.setTargetAtTime(db, ctx.currentTime, 0.02),
    setEnabled: (on: boolean) => (node.parameters.get("enabled")!.value = on ? 1 : 0),
  };
}
