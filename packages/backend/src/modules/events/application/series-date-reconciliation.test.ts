import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import {
  createSeries,
  refreshSeries,
  updateSeries,
  type SeriesStore,
  type Series,
} from "./series.js";

const input = {
  title: "Gottesdienst",
  venueId: "saal",
  eventGroupId: "sonntag",
  rule: {
    frequency: "weekly" as const,
    interval: 1,
    weekdays: [7],
    startDate: "2026-03-22",
    localTime: "10:00",
    durationMinutes: 60,
    count: 6,
  },
};
const now = new Date("2026-03-21T11:00:00Z");
const actor = (groupId: string) => ({
  simulation: false,
  canEdit: ({ eventGroupId }: { eventGroupId: string }) =>
    eventGroupId === groupId,
});
function memory() {
  const series: Series[] = [];
  const occurrences: Awaited<ReturnType<SeriesStore["occurrences"]>> = [];
  const skipped = new Map<string, Set<string>>();
  const released = new Set<string>();
  const store: SeriesStore = {
    target: async (eventGroupId) => ({ eventGroupId, campusId: "nord" }),
    venueStatus: async (venueId) =>
      venueId === "saal" || venueId === "gemeindehaus" ? "active" : null,
    validTemplate: async () => true,
    load: async (id) => series.find((item) => item.id === id) ?? null,
    save: async (data, id) => {
      const record = { ...data, id: id ?? "s" + (series.length + 1) };
      if (id) series[series.findIndex((entry) => entry.id === id)] = record;
      else series.push(record);
      return record;
    },
    occurrence: async (id) =>
      occurrences.find((item) => item.id === id && !released.has(id)) ?? null,
    occurrences: async (id) =>
      occurrences.filter(
        (item) => item.seriesId === id && !released.has(item.id),
      ),
    add: async (id, occurrence) => {
      const object = {
        ...occurrence,
        id: "e" + (occurrences.length + 1),
        seriesId: id,
        detached: false,
        archived: false,
        revision: 0,
      };
      occurrences.push(object);
      return object.id;
    },
    change: async (item, schedule, details) => {
      const next = occurrences.find(({ id }) => id === item.id);
      assert(next);
      Object.assign(next, schedule, details, { revision: next.revision + 1 });
    },
    archive: async (item) => {
      item.archived = true;
      released.add(item.id);
    },
    releaseSlot: async ({ id }) => {
      released.add(id);
    },
    setOccurrenceSlot: async (item, seriesId, date) => {
      released.delete(item.id);
      Object.assign(item, { seriesId, date });
    },
    skipped: async (id) => [...(skipped.get(id) ?? [])],
    moveSkip: async (id, date, nextId, nextDate) => {
      skipped.get(id)?.delete(date);
      skipped.set(nextId, new Set([...(skipped.get(nextId) ?? []), nextDate]));
    },
    copyPublication: async () => {},
  };
  return { store, series, occurrences, skipped };
}

describe("series date reconciliation", () => {
  it.each(["following", "all"] as const)(
    "preserves the shifted inclusive end date for %s",
    async (scope) => {
      const { store, occurrences, series } = memory();
      const rule = { ...input.rule, count: undefined };
      await createSeries(
        { ...input, rule: { ...rule, until: "2026-04-12" } },
        actor("sonntag"),
        store,
        now,
      );
      const third = occurrences[2];
      assert(third);
      await updateSeries(
        {
          occurrenceId: third.id,
          expectedRevision: 0,
          scope,
          schedule: {
            title: input.title,
            venueId: "saal",
            startsAt: "2026-04-06T08:00:00Z",
            endsAt: "2026-04-06T09:00:00Z",
          },
        },
        actor("sonntag"),
        store,
        now,
      );
      expect(series.at(-1)?.rule.until).toBe("2026-04-13");
      expect(series.at(-1)?.rule.count).toBeUndefined();
      const active = occurrences.filter(({ archived }) => !archived);
      expect(active).toHaveLength(4);
      expect(
        active
          .map(({ date }) => date)
          .sort()
          .at(-1),
      ).toBe("2026-04-13");
    },
  );
  it("ignores rule changes in single scope", async () => {
    const { store, occurrences, series } = memory();
    await createSeries(input, actor("sonntag"), store, now);
    const third = occurrences[2];
    assert(third);
    await updateSeries(
      {
        occurrenceId: third.id,
        expectedRevision: 0,
        scope: "single",
        rule: { ...input.rule, interval: 2, count: 2 },
        schedule: {
          title: input.title,
          venueId: "saal",
          startsAt: "2026-04-06T08:00:00Z",
          endsAt: "2026-04-06T09:00:00Z",
        },
      },
      actor("sonntag"),
      store,
      now,
    );
    expect(series[0]?.rule).toEqual(input.rule);
    expect(third.detached).toBe(true);
    expect(occurrences).toHaveLength(6);
  });
  it.each(["following", "all"] as const)(
    "keeps detached exceptions in the original count after a %s date move",
    async (scope) => {
      const { store, occurrences, series } = memory();
      await createSeries(
        { ...input, rule: { ...input.rule, count: 4 } },
        actor("sonntag"),
        store,
        now,
      );
      const third = occurrences[2];
      assert(third);
      const fourth = occurrences[3];
      assert(fourth);
      await updateSeries(
        {
          occurrenceId: fourth.id,
          expectedRevision: 0,
          scope: "single",
          schedule: {
            title: input.title,
            venueId: "saal",
            startsAt: "2026-04-12T12:00:00Z",
            endsAt: "2026-04-12T13:00:00Z",
          },
        },
        actor("sonntag"),
        store,
        now,
      );
      await updateSeries(
        {
          occurrenceId: third.id,
          expectedRevision: 0,
          scope,
          schedule: {
            title: input.title,
            venueId: "saal",
            startsAt: "2026-04-06T08:00:00Z",
            endsAt: "2026-04-06T09:00:00Z",
          },
        },
        actor("sonntag"),
        store,
        now,
      );
      expect(fourth).toMatchObject({ detached: true, archived: false });
      expect(fourth.startsAt.toISOString()).toBe("2026-04-12T12:00:00.000Z");
      for (const { id } of series) await refreshSeries(id, store, now);
      expect(
        occurrences
          .filter(({ archived }) => !archived)
          .map(({ startsAt }) => startsAt.toISOString().slice(0, 10))
          .sort(),
      ).toEqual(
        scope === "following"
          ? ["2026-03-22", "2026-03-29", "2026-04-06", "2026-04-12"]
          : ["2026-03-23", "2026-03-30", "2026-04-06", "2026-04-12"],
      );
    },
  );
  it.each([
    ["all", "2026-04-12", ["03-29T08", "04-05T08", "04-12T08", "04-12T10"]],
    [
      "following",
      "2026-04-12",
      ["03-22T09", "03-29T08", "04-12T08", "04-12T10"],
    ],
    ["all", "2026-03-29", ["03-15T09", "03-22T09", "03-29T08", "04-12T10"]],
    [
      "following",
      "2026-03-29",
      ["03-22T09", "03-29T08", "03-29T08", "04-12T10"],
    ],
  ] as const)(
    "keeps four actual occurrences for %s when moving the third Sunday to %s",
    async (scope, destination, expected) => {
      const { store, occurrences, series } = memory();
      await createSeries(
        { ...input, rule: { ...input.rule, count: 4 } },
        actor("sonntag"),
        store,
        now,
      );
      const [first, second, third, fourth] = occurrences;
      assert(first && second && third && fourth);
      const earlier = [first, second].map((row) => ({ ...row }));
      const edit = (
        row: typeof third,
        changeScope: "single" | "all" | "following",
        date: string,
        hour: number,
        venueId = "saal",
      ) =>
        updateSeries(
          {
            occurrenceId: row.id,
            expectedRevision: row.revision,
            scope: changeScope,
            schedule: {
              title: input.title,
              venueId,
              startsAt: `${date}T${String(hour).padStart(2, "0")}:00:00Z`,
              endsAt: `${date}T${String(hour + 1).padStart(2, "0")}:00:00Z`,
            },
          },
          actor("sonntag"),
          store,
          now,
        );
      await edit(fourth, "single", "2026-04-12", 10, "gemeindehaus");
      const exception = { ...fourth };
      await edit(third, scope, destination, 8);
      expect(fourth).toMatchObject({
        id: exception.id,
        startsAt: exception.startsAt,
        endsAt: exception.endsAt,
        venueId: exception.venueId,
        revision: exception.revision,
        detached: true,
        archived: false,
      });
      if (scope === "following") expect([first, second]).toEqual(earlier);
      expect(series.at(-1)?.rule.count).toBe(scope === "following" ? 2 : 4);
      expect(fourth.date).toBe(
        destination === "2026-04-12" ? "2026-04-19" : "2026-04-05",
      );
      for (let run = 0; run < 2; run++)
        for (const { id } of series)
          expect(await refreshSeries(id, store, now, true)).toEqual([]);
      expect(
        occurrences
          .filter(({ archived }) => !archived)
          .map(({ startsAt }) => startsAt.toISOString().slice(5, 13))
          .sort(),
      ).toEqual(expected);
    },
  );
  it.each([
    {
      scope: "all",
      day: "2026-03-29",
      hour: "08",
      dates: ["2026-03-29", "2026-04-05"],
      cutoff: "2026-04-12",
      explicit: false,
    },
    {
      scope: "all",
      day: "2026-03-15",
      hour: "09",
      dates: ["2026-03-15", "2026-03-22"],
      cutoff: "2026-03-29",
      explicit: false,
    },
    {
      scope: "following",
      day: "2026-04-05",
      hour: "08",
      dates: ["2026-04-05"],
      cutoff: "2026-04-12",
      explicit: false,
    },
    {
      scope: "following",
      day: "2026-03-22",
      hour: "09",
      dates: ["2026-03-22"],
      cutoff: "2026-03-29",
      explicit: false,
    },
    {
      scope: "all",
      day: "2026-03-29",
      hour: "08",
      dates: ["2026-03-29"],
      cutoff: "2026-04-05",
      explicit: true,
    },
    {
      scope: "following",
      day: "2026-04-05",
      hour: "08",
      dates: [],
      cutoff: "2026-04-05",
      explicit: true,
    },
  ] as const)(
    "reconciles a bounded segment with $scope, move to $day, explicit rule $explicit",
    async ({ scope, day, hour, dates, cutoff, explicit }) => {
      const { store, occurrences, series } = memory();
      const planner = actor("sonntag");
      const rule = { ...input.rule, count: 4 };
      const original = await createSeries(
        { ...input, rule },
        planner,
        store,
        now,
      );
      const [first, second, third] = occurrences;
      assert(first && second && third);
      const sibling = await updateSeries(
        {
          occurrenceId: third.id,
          expectedRevision: third.revision,
          scope: "following",
          schedule: {
            title: input.title,
            venueId: input.venueId,
            startsAt: "2026-04-05T09:00:00Z",
            endsAt: "2026-04-05T10:00:00Z",
          },
        },
        planner,
        store,
        now,
      );
      const siblingBefore = await store.load(sibling.id);
      const siblingRows = (await store.occurrences(sibling.id)).map((row) => ({
        ...row,
      }));
      const anchor = scope === "all" ? first : second;
      const firstBefore = { ...first };
      const startsAt = `${day}T${hour}:00:00Z`;
      const explicitRule = explicit
        ? { ...rule, startDate: day, interval: 2 }
        : undefined;
      const updated = await updateSeries(
        {
          occurrenceId: anchor.id,
          expectedRevision: anchor.revision,
          scope,
          schedule: {
            title: input.title,
            venueId: input.venueId,
            startsAt,
            endsAt: new Date(+new Date(startsAt) + 3600000).toISOString(),
          },
          rule: explicitRule,
        },
        planner,
        store,
        now,
      );

      expect(
        (await store.occurrences(updated.id))
          .filter(({ archived }) => !archived)
          .map(({ date }) => date)
          .sort(),
      ).toEqual(dates);
      expect(await store.load(updated.id)).toMatchObject({
        endsBefore: cutoff,
        ...(explicitRule && { rule: explicitRule }),
      });
      if (scope === "following") {
        expect(await store.load(original.id)).toMatchObject({
          endsBefore: "2026-03-29",
        });
        expect(
          (await store.occurrences(original.id)).filter(
            ({ archived }) => !archived,
          ),
        ).toEqual([firstBefore]);
      }
      for (const { id } of series)
        expect(await refreshSeries(id, store, now, true)).toEqual([]);
      expect(await store.load(sibling.id)).toEqual(siblingBefore);
      expect(await store.occurrences(sibling.id)).toEqual(siblingRows);
      expect(occurrences.filter(({ archived }) => !archived)).toHaveLength(
        explicit ? 3 : 4,
      );
    },
  );
  it("moves an omitted slot without leaving a skip on the regular destination", async () => {
    const { store, occurrences, skipped } = memory();
    const { id } = await createSeries(
      { ...input, rule: { ...input.rule, count: 4 } },
      actor("sonntag"),
      store,
      now,
    );
    const [, , third, fourth] = occurrences;
    assert(third && fourth);
    occurrences.pop();
    skipped.set(id, new Set([fourth.date]));
    await updateSeries(
      {
        occurrenceId: third.id,
        expectedRevision: third.revision,
        scope: "all",
        schedule: {
          title: input.title,
          venueId: input.venueId,
          startsAt: "2026-04-12T08:00:00Z",
          endsAt: "2026-04-12T09:00:00Z",
        },
      },
      actor("sonntag"),
      store,
      now,
    );
    expect(await store.skipped(id)).toEqual(["2026-04-19"]);
    expect(await refreshSeries(id, store, now, true)).toEqual([]);
    expect(
      occurrences
        .filter(({ archived }) => !archived)
        .map(({ date }) => date)
        .sort(),
    ).toEqual(["2026-03-29", "2026-04-05", "2026-04-12"]);
  });
  it.each(["following", "all"] as const)(
    "replaces original occurrences when moving forward with %s scope",
    async (scope) => {
      const { store, occurrences, series } = memory();
      await createSeries(
        { ...input, rule: { ...input.rule, count: 4 } },
        actor("sonntag"),
        store,
        now,
      );
      const third = occurrences[2];
      assert(third);
      await updateSeries(
        {
          occurrenceId: third.id,
          expectedRevision: third.revision,
          scope,
          schedule: {
            title: input.title,
            venueId: "saal",
            startsAt: "2026-04-06T08:00:00Z",
            endsAt: "2026-04-06T09:00:00Z",
          },
        },
        actor("sonntag"),
        store,
        now,
      );
      expect(
        occurrences
          .filter(({ archived }) => !archived)
          .map(({ date }) => date)
          .sort(),
      ).toEqual(
        scope === "following"
          ? ["2026-03-22", "2026-03-29", "2026-04-06", "2026-04-13"]
          : ["2026-03-23", "2026-03-30", "2026-04-06", "2026-04-13"],
      );
      expect(third.archived).toBe(true);
      for (const { id } of series) await refreshSeries(id, store, now);
      expect(occurrences.filter(({ archived }) => !archived)).toHaveLength(4);
    },
  );

  describe("rule changes", () => {
    const monthly = {
      frequency: "monthly" as const,
      interval: 1,
      weekdays: [7],
      ordinals: [1],
      startDate: "2026-04-05",
      localTime: "10:00",
      durationMinutes: 60,
    };
    type Rule = typeof input.rule | (typeof monthly & { until?: string });
    async function planned(rule: Rule) {
      const { store, occurrences } = memory();
      const planner = actor("sonntag");
      await createSeries({ ...input, rule }, planner, store, now);
      const on = (date: string) => {
        const row = occurrences.find(
          (item) => item.date === date && !item.archived,
        );
        assert(row, "No occurrence on " + date);
        return row;
      };
      /** Moves the occurrence on a day, by default with the whole series. */
      const move = (
        from: string,
        to: string,
        change: { rule?: Rule; scope?: "following" } = {},
      ) =>
        updateSeries(
          {
            occurrenceId: on(from).id,
            expectedRevision: on(from).revision,
            scope: "all",
            schedule: {
              title: input.title,
              venueId: input.venueId,
              startsAt: to + "T08:00:00Z",
              endsAt: to + "T09:00:00Z",
            },
            ...change,
          },
          planner,
          store,
          now,
        );
      const dates = (count: number, seriesId?: string) =>
        occurrences
          .filter((item) => !item.archived)
          .filter((item) => !seriesId || item.seriesId === seriesId)
          .map(({ date }) => date)
          .sort()
          .slice(0, count);
      return { on, move, dates };
    }

    it("keeps a removed month removed when monthly dates move", async () => {
      const { on, move, dates } = await planned(monthly);
      // The first Sunday is the 7th, but the first Monday the 1st.
      on("2026-06-07").archived = true;
      await move("2026-04-05", "2026-04-06");
      expect(dates(4)).toEqual([
        "2026-04-06",
        "2026-05-04",
        "2026-07-06",
        "2026-08-03",
      ]);
    });

    it("does not double a month that was changed on its own", async () => {
      const { on, move, dates } = await planned(monthly);
      const changed = on("2026-06-07");
      changed.detached = true;
      await move("2026-04-05", "2026-04-06");
      expect(changed).toMatchObject({ date: "2026-06-01", archived: false });
      expect(dates(4)).toEqual([
        "2026-04-06",
        "2026-05-04",
        "2026-06-01",
        "2026-07-06",
      ]);
    });

    it("keeps the last date of a split series whose days swap order", async () => {
      const { move, dates } = await planned({
        ...monthly,
        weekdays: [6, 7],
        startDate: "2026-04-04",
      });
      // June 6 stays in the first part, June 7 starts the second one.
      await move("2026-06-07", "2026-06-07", { scope: "following" });
      expect(dates(9, "s1").at(-1)).toBe("2026-06-06");
      await move("2026-04-05", "2026-04-06");
      // Saturday June 6 becomes Sunday June 7. June 1 is the Monday that
      // belongs to that weekend, so no cutoff can separate the two.
      expect(dates(9, "s1")).toEqual([
        "2026-04-05",
        "2026-04-06",
        "2026-05-03",
        "2026-05-04",
        "2026-06-01",
        "2026-06-07",
      ]);
    });

    it("keeps a following date that moves before the edited one", async () => {
      const { move, dates } = await planned({
        ...monthly,
        weekdays: [6, 7],
        startDate: "2026-04-04",
      });
      // Saturday June 6 becomes Sunday the 7th, Sunday June 7 Monday the 1st.
      await move("2026-06-06", "2026-06-07", { scope: "following" });
      expect(dates(2, "s2")).toEqual(["2026-06-01", "2026-06-07"]);
    });

    it("brings all dates back when an interval is changed and restored", async () => {
      const { move, dates } = await planned(input.rule);
      const original = dates(9);
      const day = input.rule.startDate;
      await move(day, day, { rule: { ...input.rule, interval: 2 } });
      expect(dates(3)).toEqual(["2026-03-22", "2026-04-05", "2026-04-19"]);
      await move(day, day, { rule: input.rule });
      expect(dates(9)).toEqual(original);
    });
  });
});
