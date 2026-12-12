import { describe, expect, it } from "vitest";
import { songTagKey } from "./songs";

describe("songTagKey", () => {
  it("ignores case, surrounding and repeated whitespace", () => {
    expect(songTagKey("  Ernte   Dank ")).toBe("ernte dank");
    expect(songTagKey("ÄRGER")).toBe("ärger");
  });

  it("treats composed and decomposed umlauts alike", () => {
    expect(songTagKey("Löbe")).toBe(songTagKey("Löbe"));
  });
});
