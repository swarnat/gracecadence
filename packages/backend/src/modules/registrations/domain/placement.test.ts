import { describe, expect, it } from "vitest";
import { placeBundles } from "./placement.js";

const siblings = { id: "siblings", size: 2 };
const single = { id: "single", size: 1 };
const late = { id: "late", size: 1 };

describe("placeBundles", () => {
  it("lets a single registration pass siblings who do not fit", () => {
    expect([...placeBundles([siblings, single, late], 1, false)]).toEqual([
      "single",
    ]);
  });

  it("lets nobody pass with strict order", () => {
    expect(placeBundles([siblings, single], 1, true).size).toBe(0);
  });

  it("serves bundles in their order until the places are taken", () => {
    expect([...placeBundles([siblings, single, late], 3, true)]).toEqual([
      "siblings",
      "single",
    ]);
  });

  it("places nobody new in an overbooked offer", () => {
    const placed = { id: "placed", size: 0 };
    expect([...placeBundles([single, placed], -2, false)]).toEqual(["placed"]);
  });
});
