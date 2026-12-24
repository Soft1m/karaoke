import { describe, expect, it } from "vitest";
import { MIC_DEFAULTS, checkConstraints, micConstraints, parseMic, withoutKrisp } from "./voice-chain";

describe("parseMic (saved microphone settings)", () => {
  it("uses the defaults (Standard) when nothing is saved or the value is broken", () => {
    expect(parseMic(null)).toEqual(MIC_DEFAULTS);
    expect(parseMic("not json")).toEqual(MIC_DEFAULTS);
    expect(parseMic("null")).toEqual(MIC_DEFAULTS);
    expect(MIC_DEFAULTS.noise).toBe("standard");
  });

  it("migrates the old cleanup checkbox: false → Off, true or missing → Standard", () => {
    expect(parseMic(JSON.stringify({ cleanup: false, gate: false, gateDb: -50 }))).toEqual({ noise: "off", gate: false, gateDb: -50 });
    expect(parseMic(JSON.stringify({ cleanup: true, gate: true, gateDb: -40 }))).toEqual({ noise: "standard", gate: true, gateDb: -40 });
    expect(parseMic(JSON.stringify({ gate: true, gateDb: -40 }))).toEqual({ noise: "standard", gate: true, gateDb: -40 });
  });

  it("keeps a saved noise mode and drops the old key", () => {
    expect(parseMic(JSON.stringify({ noise: "krisp", gate: true, gateDb: -45 }))).toEqual({ noise: "krisp", gate: true, gateDb: -45 });
    expect(parseMic(JSON.stringify({ noise: "off", cleanup: true, gate: true, gateDb: -45 }))).toEqual({ noise: "off", gate: true, gateDb: -45 });
  });

  it("ignores unknown or wrongly typed values", () => {
    expect(parseMic(JSON.stringify({ noise: "loud", gate: "yes", gateDb: "x" }))).toEqual(MIC_DEFAULTS);
  });
});

describe("micConstraints", () => {
  it("turns the browser's noise suppression off under Krisp but keeps echo cancellation", () => {
    expect(micConstraints("off")).toEqual({ echoCancellation: false, noiseSuppression: false, autoGainControl: false });
    expect(micConstraints("standard")).toEqual({ echoCancellation: true, noiseSuppression: true, autoGainControl: false });
    expect(micConstraints("krisp")).toEqual({ echoCancellation: true, noiseSuppression: false, autoGainControl: false });
  });

  it("uses Standard where Krisp can't run", () => {
    expect(withoutKrisp("krisp")).toBe("standard");
    expect(withoutKrisp("off")).toBe("off");
  });
});

describe("checkConstraints (the mic in the sound check)", () => {
  it("is what goes on air while nothing plays the mic back", () => {
    for (const mode of ["off", "standard"] as const) expect(checkConstraints(mode, false)).toEqual(micConstraints(mode));
  });
  it("drops only echo cancellation while singers hear themselves", () => {
    expect(checkConstraints("standard", true)).toEqual({ ...micConstraints("standard"), echoCancellation: false });
  });
});
