import { describe, expect, it } from "vitest";
import { spectrumBands } from "./spectrum";

describe("spectrumBands", () => {
  it("gives the asked number of bands between 0 and 1", () => {
    const bands = spectrumBands(new Uint8Array(1024).fill(255), 48);
    expect(bands).toHaveLength(48);
    expect(bands.every((b) => b === 1)).toBe(true);
  });

  it("is flat for silence and puts a bass tone on the left", () => {
    expect(spectrumBands(new Uint8Array(1024), 16).every((b) => b === 0)).toBe(true);
    const data = new Uint8Array(1024);
    data[2] = 255;
    const bands = spectrumBands(data, 16);
    expect(bands.indexOf(1)).toBeGreaterThanOrEqual(0);
    expect(bands.indexOf(1)).toBeLessThan(4);
    expect(bands.slice(8).every((b) => b === 0)).toBe(true);
  });
});
