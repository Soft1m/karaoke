import { describe, expect, it } from "vitest";
import { alignLines, correctOutliers, encodeLine, fillGaps, parseTokens } from "../../../public/align/core.mjs";

const vocab = parseTokens(["<unk> 0", "▁la 1", "▁da 2", "<blk> 3"].join("\n") + "\n");

/** Log-probs where frame i clearly "hears" ids[i]. */
function heard(ids: number[]) {
  const data = new Float32Array(ids.length * vocab.size).fill(Math.log(0.001));
  ids.forEach((id, t) => (data[t * vocab.size + id] = Math.log(0.99)));
  return { data, frames: ids.length };
}
const B = 3;

describe("lyric alignment", () => {
  it("tokenises known words and ignores punctuation", () => {
    expect(encodeLine("La, DA!", vocab)).toEqual([1, 2]);
    expect(encodeLine("♪ …", vocab)).toEqual([]);
  });

  it("finds where each line is sung, skipping speech that is not in the lyrics", () => {
    const frames = [2, B, 2, B, B, B, B, 1, B, B, B, 2, B];
    const times = alignLines(heard(frames), ["la", "da"], vocab);
    expect(times[0]).toBeCloseTo(7 * 0.04);
    expect(times[1]).toBeCloseTo(11 * 0.04);
  });

  it("returns null for lines it cannot read and fills them from the original rhythm", () => {
    const times = alignLines(heard([1, B, B, 2]), ["la", "♪", "da"], vocab);
    expect(times[1]).toBeNull();
    expect(fillGaps([1, null, 9], [0, 3000, 8000])).toEqual([1000, 4000, 9000]);
  });

  it("pulls back a line that breaks the rhythm, but keeps a wrong first line as heard", () => {
    const original = [500, 39000, 42000, 45000, 48000, 51000];
    const heardMs = [37000, 39500, 42500, 52000, 48500, 51500];
    expect(correctOutliers(heardMs, original)).toEqual([37000, 39500, 42500, 45500, 48500, 51500]);
  });
});
