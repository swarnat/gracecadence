import { describe, expect, it } from "vitest";
import { linkAddress } from "./link-address";

describe("addresses of links", () => {
  it.each([
    ["example.org/seite", "https://example.org/seite"],
    [" https://example.org ", "https://example.org"],
    ["buero@example.org", "mailto:buero@example.org"],
    ["tel:+491234", "tel:+491234"],
    ["javascript:alert(1)", undefined],
    ["zwei worte.de", undefined],
    ["nichts", undefined],
    ["", undefined],
  ])("completes %s", (typed, address) => {
    expect(linkAddress(typed)).toBe(address);
  });
});
