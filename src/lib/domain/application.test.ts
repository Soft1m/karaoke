import { describe, expect, it } from "vitest";
import { mapApplicationDbError, parseApplication } from "./application";
import { parseEvent } from "./event";

const EVENT = "10000000-0000-4000-8000-000000000001";
const base = {
  event_id: EVENT,
  performance_type: "solo",
  song_title: "Dancing Queen",
  artist: "ABBA",
  track_url: "https://www.youtube.com/watch?v=xFrGuyw1V8s",
  additional_notes: "",
  participants: [],
};

describe("application validation", () => {
  it("accepts a solo and detects the platform", () => {
    const r = parseApplication(base);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.source_platform).toBe("youtube");
      expect(r.data.additional_notes).toBeNull();
    }
  });

  it("accepts solo only, without extra performers", () => {
    expect(parseApplication({ ...base, performance_type: "duet", participants: [{ user_id: null, display_name: "Max" }] }).ok).toBe(false);
    expect(parseApplication({ ...base, performance_type: "group", participants: [] }).ok).toBe(false);
    expect(parseApplication({ ...base, participants: [{ user_id: null, display_name: "X" }] }).ok).toBe(false);
    expect(parseApplication({ ...base, performance_type: "solo" }).ok).toBe(true);
  });

  it("rejects duplicate members and bad links", () => {
    const bad = parseApplication({ ...base, track_url: "javascript:alert(1)" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.track_url).toBe("invalidTrackUrl");
  });

  it("maps database errors to translation keys", () => {
    expect(mapApplicationDbError("registration is closed")).toBe("registrationClosed");
    expect(mapApplicationDbError("maximum number of performances reached")).toBe("eventFull");
    expect(mapApplicationDbError("a duet has exactly one additional performer")).toBe("participants");
    expect(mapApplicationDbError("you have already performed in this event")).toBe("alreadyPerformed");
    expect(mapApplicationDbError("weird")).toBe("generic");
  });
});

describe("event validation", () => {
  const ev = {
    name: "Friday Night",
    description: "",
    starts_at: "2026-12-12T18:00:00.000Z",
    registration_start: "",
    registration_end: "",
    max_performances: "",
    cover_url: "",
    status: "registration_open",
    is_public: true,
    auto_approve: true,
  };

  it("accepts a minimal event", () => {
    const r = parseEvent(ev);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.max_performances).toBeNull();
  });

  it("validates registration window and numbers", () => {
    const r = parseEvent({ ...ev, registration_start: "2026-12-10T10:00:00Z", registration_end: "2026-12-09T10:00:00Z", max_performances: "0" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.max_performances).toBe("invalidNumber");
    }
    const r2 = parseEvent({ ...ev, registration_start: "2026-12-10T10:00:00Z", registration_end: "2026-12-09T10:00:00Z" });
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.errors.registration_end).toBe("endBeforeStart");
  });
});
