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
  const store: SeriesStore = {
    target: async (eventGroupId) => ({ eventGroupId, campusId: "nord" }),
    venueStatus: async (venueId, campusId) =>
      campusId === "nord" && (venueId === "saal" || venueId === "gemeindehaus")
        ? "active"
        : null,
    validTemplate: async () => true,
    load: async (id) => series.find((item) => item.id === id) ?? null,
    save: async (data, id) => {
      const record = { ...data, id: id ?? "s" + (series.length + 1) };
      if (id) series[series.findIndex((entry) => entry.id === id)] = record;
      else series.push(record);
      return record;
    },
    occurrence: async (id) =>
      occurrences.find((item) => item.id === id) ?? null,
    occurrences: async (id) =>
      occurrences.filter((item) => item.seriesId === id),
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
    },
    releaseSlot: async () => {},
    setOccurrenceSlot: async (item, seriesId, date) => {
      Object.assign(item, { seriesId, date });
    },
    skipped: async () => [],
    moveSkip: async () => {},
    copyPublication: async () => {},
  };
  return { store, series, occurrences };
}

describe("series occurrences", () => {
  it("materializes actual occurrences once and rejects foreign event groups and archived venues", async () => {
    const { store, occurrences } = memory();
    await expect(
      createSeries(input, actor("woche"), store, now),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      createSeries(
        { ...input, venueId: "archiv" },
        actor("sonntag"),
        store,
        now,
      ),
    ).rejects.toMatchObject({ code: "not_found" });
    const { id } = await createSeries(input, actor("sonntag"), store, now);
    expect(occurrences).toHaveLength(6);
    expect(occurrences[1]?.startsAt.toISOString()).toBe(
      "2026-03-29T08:00:00.000Z",
    );
    await refreshSeries(id, store, now);
    expect(occurrences).toHaveLength(6);
  });

  it("detaches a single occurrence and splits the series without changing it or earlier occurrences", async () => {
    const { store, occurrences, series } = memory();
    await createSeries(input, actor("sonntag"), store, now);
    const [, second, third, fourth] = occurrences;
    assert(second && third && fourth);
    const edit = (
      value: typeof second,
      scope: "single" | "following" | "all",
      hour: string,
      venueId = "saal",
    ) =>
      updateSeries(
        {
          occurrenceId: value.id,
          scope,
          expectedRevision: value.revision,
          schedule: {
            title: input.title,
            startsAt: `${value.date}T${hour}:00:00Z`,
            endsAt: `${value.date}T${hour}:45:00Z`,
            venueId,
          },
        },
        actor("sonntag"),
        store,
        now,
      );
    await edit(fourth, "single", "12", "gemeindehaus");
    expect(fourth).toMatchObject({ detached: true, venueId: "gemeindehaus" });
    const split = await edit(third, "following", "09");
    expect(series).toHaveLength(2);
    expect(split.id).toBe(series[1]?.id);
    expect(occurrences).toHaveLength(6);
    expect(second.startsAt.toISOString()).toBe("2026-03-29T08:00:00.000Z");
    expect(third.startsAt.toISOString()).toBe("2026-04-05T09:00:00.000Z");
    expect(fourth.startsAt.toISOString()).toBe("2026-04-12T12:00:00.000Z");
    expect(occurrences[5]?.startsAt.toISOString()).toBe(
      "2026-04-26T09:00:00.000Z",
    );
  });
  it.each(["single", "following", "all"] as const)(
    "retains an archived venue for %s but does not generate new occurrences there",
    async (scope) => {
      const { store, occurrences } = memory();
      const planner = actor(input.eventGroupId);
      const original = await createSeries(input, planner, store, now);
      const [, occurrence] = occurrences;
      if (!occurrence) throw new Error("Missing occurrence");
      const status = store.venueStatus.bind(store);
      store.venueStatus = async (id, campusId) =>
        id === input.venueId && campusId === "nord"
          ? "archived"
          : status(id, campusId);
      const edit = {
        occurrenceId: occurrence.id,
        scope,
        expectedRevision: occurrence.revision,
        schedule: {
          title: "Späterer Gottesdienst",
          venueId: occurrence.venueId,
          startsAt: new Date(+occurrence.startsAt + 3600000).toISOString(),
          endsAt: new Date(+occurrence.endsAt + 3600000).toISOString(),
        },
      };
      await expect(
        updateSeries(edit, actor("fremd"), store, now),
      ).rejects.toMatchObject({ code: "forbidden" });
      await expect(
        updateSeries(
          {
            ...edit,
            schedule: { ...edit.schedule, venueId: "anderes-archiv" },
          },
          planner,
          store,
          now,
        ),
      ).rejects.toMatchObject({ code: "not_found" });
      const unmaterialized = occurrences.pop();
      if (!unmaterialized) throw new Error("Missing future occurrence");
      expect(await refreshSeries(original.id, store, now)).toEqual([]);
      occurrences.push(unmaterialized);
      if (scope === "all")
        await expect(
          updateSeries(
            { ...edit, rule: { ...input.rule, count: 7 } },
            planner,
            store,
            now,
          ),
        ).rejects.toMatchObject({ code: "not_found" });
      const updated = await updateSeries(edit, planner, store, now);
      expect(occurrence).toMatchObject({
        title: edit.schedule.title,
        venueId: input.venueId,
        startsAt: new Date(edit.schedule.startsAt),
      });
      expect(occurrences).toHaveLength(6);
      expect(
        await refreshSeries(updated.id, store, new Date("2026-04-04")),
      ).toEqual([]);
    },
  );
});
