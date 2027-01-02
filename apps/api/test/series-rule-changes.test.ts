import { expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { apiTest } from "./support/api";
import { runDailyJob } from "./support/daily-job";
import { berlinAt, dayAfter, sundayInSecondWeek } from "./support/dates";

const { env, office } = apiTest();

async function plan(title: string, rule: object) {
  const { id: campusId } = await office.add("/api/admin/directory/campuses", {
    name: title,
  });
  const venue = await office.add("/api/venues", {
    name: "Saal",
    room: "Saal",
    campusId,
  });
  const group = await office.add("/api/event-groups", {
    name: title,
    campusId,
  });
  const complete = { localTime: "10:00", durationMinutes: 60, ...rule };
  await office.add("/api/calendar/series", {
    title,
    eventGroupId: group.id,
    venueId: venue.id,
    rule: complete,
  });
  const active = () =>
    env.db.event.findMany({
      where: { eventGroupId: group.id, archivedAt: null },
      include: { appointment: true },
      orderBy: { appointment: { startsAt: "asc" } },
    });
  const dates = async () =>
    (await active()).map(({ appointment }) =>
      appointment.startsAt.toISOString().slice(0, 10),
    );
  /** Changes the whole series through one of its events. */
  async function change(index: number, days: number, next?: object) {
    const event = requireFixture((await active())[index]);
    const { startsAt, endsAt, revision } = event.appointment;
    const shifted = (time: Date) =>
      new Date(+time + days * 24 * 3600000).toISOString();
    await office.json("/api/calendar/series/occurrences/" + event.id, "PATCH", {
      scope: "all",
      expectedRevision: revision,
      schedule: {
        title,
        venueId: venue.id,
        startsAt: shifted(startsAt),
        endsAt: shifted(endsAt),
      },
      rule: next && { ...complete, ...next },
    });
  }
  return { active, dates, change };
}

it("lässt einen entfernten Monat beim Verlegen einer monatlichen Serie weg", async () => {
  const { active, dates, change } = await plan("Monatsserie", {
    frequency: "monthly",
    interval: 1,
    weekdays: [6, 7],
    ordinals: [1],
    startDate: dayAfter(7),
  });
  const months = (days: string[]) => days.map((day) => day.slice(0, 7));
  const all = months(await dates());
  const removed = requireFixture(all[5]);
  for (const event of await active())
    if (event.appointment.startsAt.toISOString().startsWith(removed))
      await office.json(`/api/events/${event.id}/archive`, "PATCH", {});
  const kept = all.filter((month) => month !== removed);
  expect(months(await dates())).toEqual(kept);

  // Saturdays move to Sundays, which other removed dates still hold.
  await change(3, 1);
  const moved = await dates();
  expect(months(moved).filter((month) => month === removed)).toEqual([]);
  // Near the end of the planned year the move may cross its limit.
  const limit = dayAfter(365).slice(0, 7);
  const inside = (list: string[]) =>
    new Set(list.filter((month) => month < limit));
  expect(inside(months(moved))).toEqual(inside(kept));
  await runDailyJob(env.databaseUrl, "gemeinde-calendar-series");
  expect(await dates()).toEqual(moved);
});

it("bringt nach einem zurückgenommenen Intervall alle Termine wieder", async () => {
  const sunday = sundayInSecondWeek();
  const { dates, change } = await plan("Intervallserie", {
    frequency: "weekly",
    interval: 1,
    weekdays: [7],
    startDate: dayAfter(sunday),
    count: 4,
  });
  const weekly = [0, 7, 14, 21].map((days) => dayAfter(sunday + days));
  expect(await dates()).toEqual(weekly);
  await change(0, 0, { interval: 2 });
  expect(await dates()).toEqual(
    [0, 14, 28, 42].map((days) => dayAfter(sunday + days)),
  );
  await change(0, 0, { interval: 1 });
  expect(await dates()).toEqual(weekly);
  expect(+berlinAt(sunday)).toBeGreaterThan(Date.now());
});
