/**
 * Loudness 0…1 of `count` bands of an analyser's frequency data, spaced like octaves (narrow at the bass, wide at
 * the top), as the old players drew their spectrum. The highest tenth of the data is left out: it barely moves.
 */
export function spectrumBands(data: ArrayLike<number>, count: number): number[] {
  const top = Math.max(2, Math.floor(data.length * 0.9));
  const bands: number[] = [];
  let from = 1; // bin 0 is the constant offset, not a tone
  for (let i = 0; i < count; i++) {
    const to = Math.max(from + 1, Math.round(Math.pow(top, (i + 1) / count)));
    let max = 0;
    for (let b = from; b < Math.min(to, data.length); b++) max = Math.max(max, data[b]);
    bands.push(max / 255);
    from = Math.min(to, data.length - 1);
  }
  return bands;
}
