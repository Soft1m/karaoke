import { describe, expect, it } from "vitest";
import { canGoLive, isPerformanceOver } from "./live";

describe("who may go live", () => {
  it("lets the next and the current performer in, nobody else", () => {
    const allowed = ["waiting", "next", "performing", "completed", "skipped"].filter((queue_status) => canGoLive({ application_status: "approved", queue_status }));
    expect(allowed).toEqual(["next", "performing"]);
  });

  it("needs an approved application", () => {
    for (const application_status of ["pending", "rejected", "cancelled"]) expect(canGoLive({ application_status, queue_status: "next" })).toBe(false);
  });

  it("tells a finished turn from one that hasn't come", () => {
    expect(isPerformanceOver({ application_status: "approved", queue_status: "completed" })).toBe(true);
    expect(isPerformanceOver({ application_status: "approved", queue_status: "waiting" })).toBe(false);
  });
});
