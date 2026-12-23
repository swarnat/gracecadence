import { describe, expect, it } from "vitest";
import { selectAnnouncements } from "./announcement-selection";

const today = "2026-12-24";
const item = (id: string, deleteOn: string) => ({
  id,
  deleteOn,
  fileName: id + ".png",
});
const nothing = { known: new Set<string>(), chosen: new Set<string>() };

describe("selectAnnouncements", () => {
  it("chooses all images except those on their deletion day", () => {
    const { chosen } = selectAnnouncements(
      [item("today", today), item("tomorrow", "2026-12-25")],
      nothing,
      today,
    );
    expect([...chosen]).toEqual(["tomorrow"]);
  });

  it("keeps the choice of the user and adds only new images", () => {
    const first = item("first", "2027-01-01");
    const second = item("second", today);
    const state = selectAnnouncements(
      [first, second, item("third", "2027-01-01")],
      {
        known: new Set(["first", "second", "gone"]),
        chosen: new Set(["second", "gone"]),
      },
      today,
    );
    expect([...state.chosen]).toEqual(["second", "third"]);
    expect([...state.known]).toEqual(["first", "second", "third"]);
  });
});
