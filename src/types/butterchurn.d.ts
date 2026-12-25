// The packages ship no types; this is the part the stage visualizer uses.
declare module "butterchurn" {
  export type Visualizer = {
    connectAudio(node: AudioNode): void;
    disconnectAudio(node: AudioNode): void;
    loadPreset(preset: unknown, blendSeconds: number): void;
    setRendererSize(width: number, height: number): void;
    render(): void;
  };
  const butterchurn: {
    createVisualizer(ctx: AudioContext, canvas: HTMLCanvasElement, options: { width: number; height: number; pixelRatio?: number }): Visualizer;
  };
  export default butterchurn;
}
declare module "butterchurn-presets/lib/butterchurnPresetsMinimal.min.js" {
  const pack: { getPresets(): Record<string, unknown> };
  export default pack;
}
