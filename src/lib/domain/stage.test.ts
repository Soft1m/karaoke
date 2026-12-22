import { describe, expect, it } from "vitest";
import { AIR_CHOICE_TTL_MS, pickOnAir } from "./stage";

const now = 1_000_000_000_000;
const a = { identity: "performer:u1:p1", performanceId: "p1" };
const b = { identity: "performer:u2:p2", performanceId: "p2" };
const choose = (identity: string | null, during: string | null, at = now) => ({ identity, during, at });

describe("pickOnAir", () => {
  it("follows the queue: only the performing one, whatever the connection order", () => {
    expect(pickOnAir([b, a], null, "p1", now)).toBe(a.identity);
  });
  it("keeps the next performer off air until the queue reaches them", () => {
    expect(pickOnAir([b], null, "p1", now)).toBeNull();
    expect(pickOnAir([b], null, null, now)).toBeNull();
    expect(pickOnAir([a, b], null, "p2", now)).toBe(b.identity);
  });
  it("lets the host switch or take everyone off air", () => {
    expect(pickOnAir([a, b], choose(b.identity, "p1"), "p1", now)).toBe(b.identity);
    expect(pickOnAir([a, b], choose(null, "p1"), "p1", now)).toBeNull();
  });
  it("does not replace a chosen performer who dropped out", () => {
    expect(pickOnAir([a], choose(b.identity, "p1"), "p1", now)).toBeNull();
  });
  it("ends the choice when the queue moves on or it is stale", () => {
    expect(pickOnAir([a, b], choose(null, "p1"), "p2", now)).toBe(b.identity);
    expect(pickOnAir([a, b], choose(b.identity, "p1", now - AIR_CHOICE_TTL_MS), "p1", now)).toBe(a.identity);
  });
});
