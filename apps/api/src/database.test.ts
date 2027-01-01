import { describe, expect, it } from "vitest";
import { sameText } from "./database";

describe("sameText", () => {
  it("escapes the wildcards of a pattern", () => {
    expect(sameText(String.raw`a_b%\c`)).toEqual({
      equals: String.raw`a\_b\%\\c`,
      mode: "insensitive",
    });
  });
});
