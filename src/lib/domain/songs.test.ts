import { describe, expect, it } from "vitest";
import { pickSong, songSlots } from "./songs";

const row = (id: string, application_status = "approved", queue_status = "waiting") => ({ id, application_status, queue_status });

describe("songSlots", () => {
  it("allows a second song and no third", () => {
    expect(songSlots([]).canAdd).toBe(true);
    expect(songSlots([row("a")]).canAdd).toBe(true);
    expect(songSlots([row("a"), row("b", "rejected")]).canAdd).toBe(false);
  });
  it("frees the place of a cancelled song, but not of a sung one", () => {
    expect(songSlots([row("a"), row("b", "cancelled")]).canAdd).toBe(true);
    const r = songSlots([row("a"), row("b", "cancelled", "completed")]);
    expect(r.canAdd).toBe(false);
    expect(r.songs.map((s) => s.id)).toEqual(["a"]);
  });
});

describe("pickSong", () => {
  const songs = [row("a"), row("b")];
  it("shows the song asked for, else the first one", () => {
    expect(pickSong(songs, "b", false)?.id).toBe("b");
    expect(pickSong(songs, "gone", false)?.id).toBe("a");
    expect(pickSong(songs, "new", false)?.id).toBe("a");
  });
  it("gives the empty form only when there is room", () => {
    expect(pickSong([row("a")], "new", true)).toBeUndefined();
    expect(pickSong([], undefined, true)).toBeUndefined();
  });
});
