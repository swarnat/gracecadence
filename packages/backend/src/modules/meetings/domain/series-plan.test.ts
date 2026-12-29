import { changedRule, shiftDay, slotMover } from "@gemeinde/foundation";
import { describe, expect, it } from "vitest";
import {
  planSeries,
  upcomingMeetings,
  type MeetingSeries,
  type SeriesMeeting,
} from "./series-plan.js";

const now = new Date("2027-01-06T12:00:00Z");
/** Wednesdays at 18:00; the first one is today and still ahead. */
const series: MeetingSeries = {
  title: "Hauskreis",
  location: "Bei Familie Beispiel",
  rule: {
    frequency: "weekly",
    interval: 1,
    weekdays: [3],
    startDate: "2027-01-06",
    localTime: "18:00",
    durationMinutes: 120,
    count: 4,
  },
};
const [first, second, third, fourth] = [
  "2027-01-06",
  "2027-01-13",
  "2027-01-20",
  "2027-01-27",
] as const;
const stored = (overrides: Record<string, Partial<SeriesMeeting>> = {}) =>
  upcomingMeetings(series, now).map((entry): SeriesMeeting => ({
    ...entry,
    id: entry.date,
    detached: false,
    archived: false,
    ...overrides[entry.date],
  }));
const thursdays = {
  ...series,
  rule: { ...series.rule, weekdays: [4], startDate: "2027-01-07" },
};

const shifted = (count: number) => ({
  localTime: series.rule.localTime,
  moveSlot: (day: string) => shiftDay(day, count),
});

describe("planSeries", () => {
  it("plans every date once and changes nothing when it runs again", () => {
    const { added, changed } = planSeries(series, [], now);
    expect(added.map(({ date }) => date)).toEqual([
      first,
      second,
      third,
      fourth,
    ]);
    expect(changed).toEqual([]);
    expect(planSeries(series, stored(), now)).toEqual({
      added: [],
      changed: [],
    });
  });

  it("never plans a meeting that would already have started", () => {
    const later = new Date("2027-01-06T17:30:00Z");
    expect(planSeries(series, [], later).added.map(({ date }) => date)).toEqual(
      [second, third, fourth],
    );
  });

  it("keeps started meetings and those changed or removed on their own", () => {
    const meetings = stored({
      [second]: { detached: true, title: "Ausflug" },
      [third]: { detached: true, archived: true },
    });
    const later = new Date("2027-01-07T12:00:00Z");
    const { added, changed } = planSeries(
      { ...series, title: "Bibelkreis" },
      meetings,
      later,
    );
    expect(added).toEqual([]);
    expect(changed).toEqual([
      expect.objectContaining({ id: fourth, title: "Bibelkreis" }),
    ]);
  });

  it.each([1, -1])("moves the slots of all meetings by %i day", (moved) => {
    const target = {
      ...series,
      rule: {
        ...series.rule,
        weekdays: [3 + moved],
        startDate: shiftDay(first, moved),
      },
    };
    const meetings = stored({ [third]: { detached: true, archived: true } });
    const { added, changed } = planSeries(
      target,
      meetings,
      now,
      shifted(moved),
    );
    expect(added).toEqual([]);
    const slots = new Map(changed.map(({ id, date }) => [id, date]));
    // The removed week stays removed on its new day.
    expect(slots.get(third)).toBe(shiftDay(third, moved));
    expect(changed.find(({ id }) => id === third)?.archived).toBe(true);
    expect(changed.find(({ id }) => id === second)?.startsAt).toEqual(
      new Date(shiftDay(second, moved) + "T17:00:00Z"),
    );
  });

  it("gives up the slot of a started meeting instead of using it twice", () => {
    const later = new Date("2027-01-07T12:00:00Z");
    const { changed } = planSeries(series, stored(), later, shifted(-7));
    expect(changed.find(({ id }) => id === second)).toMatchObject({
      date: null,
      archived: true,
    });
    const slots = changed.flatMap(({ date }) => date ?? []);
    expect(new Set(slots).size).toBe(slots.length);
    expect(slots).not.toContain(first);
  });

  it.each([
    {
      name: "a month with another distance",
      rule: { weekdays: [1], ordinals: [1] },
      from: "2027-03-01",
      to: "2027-03-02",
      removed: "2027-06-07",
      slot: "2027-06-01",
    },
    {
      // April 22 and April 29 both lead to the last Friday.
      name: "a day that two meetings lead to",
      rule: { weekdays: [4], ordinals: [4, -1] },
      from: "2027-01-28",
      to: "2027-01-29",
      removed: "2027-04-29",
      slot: "2027-04-30",
    },
  ])("keeps a removed meeting removed in $name", (example) => {
    const { from, to, removed, slot } = example;
    const monthly: MeetingSeries = {
      ...series,
      rule: {
        ...example.rule,
        frequency: "monthly",
        interval: 1,
        startDate: from,
        localTime: "18:00",
        durationMinutes: 120,
      },
    };
    const meetings = upcomingMeetings(monthly, now).map(
      (entry): SeriesMeeting => ({
        ...entry,
        id: entry.date,
        detached: entry.date === removed,
        archived: entry.date === removed,
      }),
    );
    const rule = changedRule(monthly.rule, {
      date: from,
      next: {
        startsAt: new Date(to + "T17:00:00Z"),
        endsAt: new Date(to + "T19:00:00Z"),
      },
      scope: "all",
    });
    const { added, changed } = planSeries({ ...monthly, rule }, meetings, now, {
      localTime: monthly.rule.localTime,
      moveSlot: slotMover(monthly.rule, from, to),
    });
    expect(added.map(({ date }) => date)).not.toContain(slot);
    expect(changed.filter(({ date }) => date === slot)).toEqual([
      expect.objectContaining({ id: removed, archived: true }),
    ]);
  });

  it.each([
    ["at the same time", "18:00"],
    ["to an earlier time", "10:00"],
  ])(
    "moves a removed week again after its old start, %s",
    (_name, localTime) => {
      // The removed Wednesday already stands for Thursday, January 14.
      const meetings = stored({ [second]: { detached: true, archived: true } })
        .filter(({ id }) => id !== first)
        .map((meeting) => {
          const date = shiftDay(meeting.id, 1);
          return meeting.archived
            ? { ...meeting, date }
            : { ...meeting, date, startsAt: new Date(date + "T17:00:00Z") };
        });
      const fridays = {
        ...series,
        rule: {
          ...series.rule,
          weekdays: [5],
          startDate: "2027-01-08",
          localTime,
        },
      };
      const noon = new Date("2027-01-14T11:00:00Z");
      const { added, changed } = planSeries(
        fridays,
        meetings,
        noon,
        shifted(1),
      );
      expect(added).toEqual([]);
      expect(changed.find(({ id }) => id === second)).toMatchObject({
        date: "2027-01-15",
        archived: true,
      });
    },
  );

  it("removes dates that an explicit rule drops and brings them back", () => {
    const dropped = planSeries(thursdays, stored(), now);
    expect(dropped.changed.every(({ archived }) => archived)).toBe(true);
    expect(dropped.added).toHaveLength(4);
    const back = planSeries(series, dropped.changed, now);
    expect(back.added).toEqual([]);
    expect(back.changed.every(({ archived }) => !archived)).toBe(true);
  });
});
