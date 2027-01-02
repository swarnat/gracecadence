import { describe, expect, it } from "vitest";
import { screenSteps, screenTime } from "./screen";
import type { PublicEvent } from "./types";

const event = (
  id: string,
  startsAt: string,
  endsAt: string,
  canceled = false,
) => ({ id, startsAt, endsAt, canceled }) as PublicEvent;
const ids = (steps: ReturnType<typeof screenSteps>) =>
  steps.map(({ events, image }) => image ?? events.map(({ id }) => id));

const keep = (id: string, deleteOn = "2027-01-31") => ({ id, deleteOn });

/** Saturday evening in the parish; "late" ends after midnight. */
const evening = new Date("2027-01-02T22:30:00Z");
const late = event("late", "2027-01-02T21:00:00Z", "2027-01-02T23:30:00Z");
const canceled = event(
  "canceled",
  "2027-01-02T09:00:00Z",
  "2027-01-02T10:00:00Z",
  true,
);
const sunday = event("sunday", "2027-01-03T09:00:00Z", "2027-01-03T10:00:00Z");

describe("foyer screen", () => {
  it("drops what is over by the clock, without a new answer", () => {
    const view = { events: [canceled, late, sunday], announcements: [] };
    const at = (now: string) =>
      ids(screenSteps(view, new Map(), new Date(now)));
    expect(ids(screenSteps(view, new Map(), evening))).toEqual([
      ["canceled", "late", "sunday"],
    ]);
    expect(at("2027-01-02T23:10:00Z")).toEqual([["late", "sunday"]]);
    expect(at("2027-01-02T23:30:00Z")).toEqual([["sunday"]]);
    expect(at("2027-01-03T10:00:00Z")).toEqual([[]]);
  });

  it("splits events into pages and adds only loaded images", () => {
    const events = ["a", "b", "c", "d", "e"].map((id) => ({ ...sunday, id }));
    const view = { events, announcements: [keep("first"), keep("second")] };
    const images = new Map([["second", "blob:2"]]);
    expect(ids(screenSteps(view, images, evening))).toEqual([
      ["a", "b", "c", "d"],
      ["e"],
      "blob:2",
    ]);
    expect(ids(screenSteps({ ...view, events: [] }, images, evening))).toEqual([
      "blob:2",
    ]);
  });

  it("drops an announcement after its last day, without a new answer", () => {
    const view = { events: [], announcements: [keep("basar", "2027-01-02")] };
    const images = new Map([["basar", "blob:basar"]]);
    const at = (now: string) => ids(screenSteps(view, images, new Date(now)));
    expect(at("2027-01-02T22:59:00Z")).toEqual(["blob:basar"]);
    expect(at("2027-01-02T23:00:00Z")).toEqual([[]]);
  });

  it("names the day as seen from today", () => {
    const text = (item: PublicEvent, now = evening) =>
      screenTime(item, now, (key, values) => key + (values?.day ?? ""));
    expect(text(late)).toBe("screens.today, 22:00");
    expect(text(sunday)).toBe("screens.tomorrow, 10:00");
    expect(text(sunday, new Date("2027-01-01T12:00:00Z"))).toBe(
      "Sonntag, 3. Januar 2027, 10:00",
    );
    const camp = { ...sunday, endsAt: "2027-01-05T10:00:00Z" };
    expect(text(camp, new Date("2027-01-04T12:00:00Z"))).toBe(
      "screens.untilDienstag, 5. Januar 2027",
    );
    // On the last day it still runs; the start would mislead.
    expect(text(late, new Date("2027-01-02T23:10:00Z"))).toBe(
      "screens.untilscreens.today, 00:30",
    );
  });
});
