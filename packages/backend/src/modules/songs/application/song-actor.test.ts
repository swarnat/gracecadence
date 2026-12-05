import { describe, expect, it } from "vitest";
import { songActor } from "./use-cases.js";

const principal = (...granted: string[]) => ({
  simulation: false,
  allows: (permission: string) => granted.includes(permission),
});

describe("songActor", () => {
  it("derives reading and importing from the song permissions", () => {
    expect(songActor(principal("song.read"))).toMatchObject({
      canRead: true,
      canImport: false,
    });
    expect(songActor(principal("settings.manage"))).toMatchObject({
      canRead: true,
      canImport: true,
    });
    expect(songActor(principal())).toMatchObject({
      canRead: false,
      canImport: false,
    });
  });
});
