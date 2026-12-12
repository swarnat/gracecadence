import { describe, expect, it } from "vitest";
import { songActor } from "./song-actor.js";

const principal = (...granted: string[]) => ({
  simulation: false,
  allows: (permission: string) => granted.includes(permission),
});

describe("songActor", () => {
  it("derives reading and importing from the song permissions", () => {
    expect(songActor(principal("song.read"))).toMatchObject({
      canRead: true,
      canEdit: false,
    });
    expect(songActor(principal("settings.manage"))).toMatchObject({
      canRead: true,
      canEdit: true,
      canArrange: false,
    });
    expect(songActor(principal("song.edit"))).toMatchObject({
      canEdit: true,
      canArrange: true,
    });
    expect(songActor(principal())).toMatchObject({
      canRead: false,
      canEdit: false,
    });
  });
});
