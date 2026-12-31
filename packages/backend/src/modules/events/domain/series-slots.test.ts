import { shiftDay } from "@gemeinde/foundation";
import { describe, expect, it } from "vitest";
import { exceptionSlots, skipMoves } from "./series-slots.js";

const later = (day: string) => shiftDay(day, 7);

describe("slots of a moved series", () => {
  it("gives a slot that two exceptions lead to only to the changed one", () => {
    const removed = { date: "2027-01-03", detached: false };
    const changed = { date: "2027-01-10", detached: true };
    expect(exceptionSlots([removed, changed], () => "2027-01-17")).toEqual([
      { occurrence: changed, date: "2027-01-17" },
      { occurrence: removed, date: null },
    ]);
  });

  it("moves omitted dates one after the other into free slots", () => {
    expect(skipMoves(["2027-01-03", "2027-01-10"], later, false)).toEqual([
      { from: "2027-01-10", to: "2027-01-17" },
      { from: "2027-01-03", to: "2027-01-10" },
    ]);
  });

  it("leaves omitted dates without a free destination", () => {
    const dates = ["2027-01-03", "2027-01-10"];
    expect(skipMoves(dates, () => null, false)).toEqual([]);
    expect(skipMoves(dates, () => "2027-01-17", false)).toEqual([
      { from: "2027-01-03", to: "2027-01-17" },
    ]);
  });

  it("moves omitted dates into a new series even on the same day", () => {
    expect(skipMoves(["2027-01-03"], (day) => day, true)).toEqual([
      { from: "2027-01-03", to: "2027-01-03" },
    ]);
    expect(skipMoves(["2027-01-03"], (day) => day, false)).toEqual([]);
  });
});
