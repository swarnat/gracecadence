import { describe, expect, it } from "vitest";
import {
  authorizeArrangementRead,
  authorizeArrangementWrite,
} from "./arrangements.js";
import { songActor } from "./song-actor.js";

const actor = (granted: string[], simulation = false) =>
  songActor({
    simulation,
    allows: (permission: string) => granted.includes(permission),
  });

describe("arrangement permissions", () => {
  it("lets every song reader read arrangements", () => {
    expect(() => {
      authorizeArrangementRead(actor(["song.read"]));
    }).not.toThrow();
    expect(() => {
      authorizeArrangementRead(actor([]));
    }).toThrow(expect.objectContaining({ code: "forbidden" }));
  });

  it("needs song.edit itself to change arrangements", () => {
    expect(() => {
      authorizeArrangementWrite(actor(["song.edit"]));
    }).not.toThrow();
    for (const granted of [["song.read"], ["settings.manage"]])
      expect(() => {
        authorizeArrangementWrite(actor(granted));
      }).toThrow(expect.objectContaining({ code: "forbidden" }));
  });

  it("keeps the permission simulation read-only", () => {
    expect(() => {
      authorizeArrangementWrite(actor(["song.edit"], true));
    }).toThrow(expect.objectContaining({ code: "forbidden" }));
  });
});
