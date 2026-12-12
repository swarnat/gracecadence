import { requireFixture } from "../../../tests/fixture";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PgBoss } from "pg-boss";
import { expect, it } from "vitest";
import { apiTest } from "./support/api";
import { dayAfter, berlinAt, sundayInSecondWeek } from "./support/dates";

const { env, office, person } = apiTest();

it.each([
  { scope: "all", direction: "later", expected: [7, 14, 21, 21] },
  { scope: "following", direction: "later", expected: [0, 7, 21, 21] },
  { scope: "all", direction: "earlier", expected: [-7, 0, 7, 21] },
  { scope: "following", direction: "earlier", expected: [0, 7, 7, 21] },
] as const)(
  "preserves four occurrences when moving $scope one week $direction and running daily refresh",
  async ({ scope, direction, expected }) => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: `Collision ${scope} ${direction}`,
    });
    const venue = await office.add("/api/venues", {
      name: "Regular hall",
      room: "Saal",
      campusId: campus.id,
    });
    const exceptionVenue = await office.add("/api/venues", {
      name: "Exception hall",
      room: "Saal",
      campusId: campus.id,
    });
    const group = await office.add("/api/event-groups", {
      name: "Collision group",
      campusId: campus.id,
    });
    const dates = dayAfter;
    const daysUntilFirstSunday = sundayInSecondWeek();
    const startDate = dates(daysUntilFirstSunday);
    await office.add("/api/calendar/series", {
      title: "Collision series",
      eventGroupId: group.id,
      venueId: venue.id,
      rule: {
        frequency: "weekly",
        interval: 1,
        weekdays: [7],
        startDate,
        localTime: "10:00",
        durationMinutes: 60,
        count: 4,
      },
    });
    const read = () =>
      env.db.event.findMany({
        where: { eventGroupId: group.id, archivedAt: null },
        include: { appointment: true },
        orderBy: [{ appointment: { startsAt: "asc" } }, { id: "asc" }],
      });
    const [first, second, third, fourth] = await read();
    assert(first && second && third && fourth);
    const moveHours = (time: Date, hours: number) =>
      new Date(+time + hours * 3600000).toISOString();
    const edit = (row: typeof fourth, command: object) =>
      office.json<{ id: string }>(
        "/api/calendar/series/occurrences/" + row.id,
        "PATCH",
        { expectedRevision: row.appointment.revision, ...command },
      );
    await edit(fourth, {
      scope: "single",
      schedule: {
        title: "Detached Sunday",
        venueId: exceptionVenue.id,
        startsAt: moveHours(fourth.appointment.startsAt, 2),
        endsAt: moveHours(fourth.appointment.endsAt, 2),
      },
    });
    const getException = () =>
      env.db.appointment.findUniqueOrThrow({
        where: { id: fourth.appointmentId },
      });
    const exception = await getException();
    const staleSkip = await env.db.seriesSkip.create({
      data: {
        seriesId: requireFixture(exception.seriesId),
        date: requireFixture(exception.occurrenceDate),
      },
    });
    const task = await person(
      `Collision ${scope} ${direction}`,
      `collision-${scope}-${direction}@example.test`,
    );
    await env.db.eventAgenda.create({
      data: {
        eventId: fourth.id,
        revision: 0,
        items: [
          {
            id: randomUUID(),
            title: "Welcome",
            duration: 5,
            notes: "",
            song: null,
            tasks: [{ title: "Sound check", personId: task.id }],
          },
        ],
      },
    });
    const destination = direction === "later" ? fourth : second;
    const updated = await edit(third, {
      scope,
      schedule: {
        title: third.appointment.title,
        venueId: venue.id,
        startsAt: destination.appointment.startsAt.toISOString(),
        endsAt: destination.appointment.endsAt.toISOString(),
      },
    });
    const active = await read();
    expect(active).toHaveLength(4);
    const berlinHour = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Europe/Berlin",
      hour: "2-digit",
      minute: "2-digit",
    });
    const berlinDay = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Europe/Berlin",
    });
    const dayOffset = (date: Date) =>
      (+new Date(berlinDay.format(date)) - +new Date(startDate)) / 86400000;
    expect(
      active.map(({ appointment }) => dayOffset(appointment.startsAt)),
    ).toEqual(expected);
    expect(
      active.map(({ appointment }) => berlinHour.format(appointment.startsAt)),
    ).toEqual(["10:00", "10:00", "10:00", "12:00"]);
    if (scope === "following")
      for (const earlier of [first, second])
        expect(active.find(({ id }) => id === earlier.id)).toEqual(earlier);
    const logicalDate = new Date(
      dates(daysUntilFirstSunday + (direction === "later" ? 28 : 14)) +
        "T00:00:00Z",
    );
    expect(await getException()).toMatchObject({
      id: exception.id,
      title: exception.title,
      venueId: exception.venueId,
      startsAt: exception.startsAt,
      endsAt: exception.endsAt,
      revision: exception.revision,
      scheduleVersion: exception.scheduleVersion,
      detached: true,
      archivedAt: null,
      seriesId: updated.id,
      occurrenceDate: logicalDate,
    });
    expect(
      await env.db.seriesSkip.findMany({
        where: { seriesId: { in: [staleSkip.seriesId, updated.id] } },
      }),
    ).toEqual([{ id: staleSkip.id, seriesId: updated.id, date: logicalDate }]);
    if (scope === "all" && direction === "earlier")
      expect(
        await env.db.appointment.findUniqueOrThrow({
          where: { id: third.appointmentId },
        }),
      ).toMatchObject({
        archivedAt: expect.any(Date) as unknown,
        seriesId: null,
        occurrenceDate: null,
      });
    expect(
      await env.db.eventOutbox.count({
        where: { eventId: fourth.id, revision: { gt: exception.revision } },
      }),
    ).toBe(0);
    expect(
      await env.db.outboundMail.count({
        where: { key: { endsWith: ":" + task.id } },
      }),
    ).toBe(0);
    expect(
      (
        await env.db.appointmentSeries.findUniqueOrThrow({
          where: { id: updated.id },
        })
      ).rule,
    ).toMatchObject({ count: scope === "all" ? 4 : 2 });
    const queue = "gemeinde-calendar-series";
    const boss = new PgBoss(env.databaseUrl);
    await boss.start();
    try {
      for (let run = 0; run < 2; run++) {
        const id = await boss.send(queue);
        expect(id).toBeTruthy();
        await expect
          .poll(
            async () =>
              (await boss.findJobs(queue, { id: requireFixture(id) }))[0]
                ?.state,
            { timeout: 15000 },
          )
          .toBe("completed");
        expect(await read()).toEqual(active);
      }
    } finally {
      await boss.stop();
    }
  },
);

it.each([
  { scope: "all", days: 7 },
  { scope: "all", days: -7 },
  { scope: "following", days: 7 },
  { scope: "following", days: -7 },
] as const)(
  "preserves split-series slots when moving a bounded segment with $scope by $days days",
  async ({ scope, days }) => {
    const title = `Bounded series ${scope} ${days}`;
    const campus = await office.add("/api/admin/directory/campuses", {
      name: title,
    });
    const venue = await office.add("/api/venues", {
      name: "Regular hall",
      room: "Saal",
      campusId: campus.id,
    });
    const group = await office.add("/api/event-groups", {
      name: title,
      campusId: campus.id,
    });
    const firstSunday = sundayInSecondWeek();
    const dateAt = (offset: number) => dayAfter(firstSunday + offset);
    const timeAt = (offset: number, hour: number) =>
      berlinAt(
        firstSunday + offset,
        String(hour).padStart(2, "0") + ":00",
      ).toISOString();
    const original = await office.add<{ id: string; eventIds: string[] }>(
      "/api/calendar/series",
      {
        title,
        eventGroupId: group.id,
        venueId: venue.id,
        rule: {
          frequency: "weekly",
          interval: 1,
          weekdays: [7],
          startDate: dateAt(0),
          localTime: "10:00",
          durationMinutes: 60,
          count: 4,
        },
      },
    );
    const read = () =>
      env.db.event.findMany({
        where: { eventGroupId: group.id },
        include: { appointment: true },
        orderBy: [{ appointment: { startsAt: "asc" } }, { id: "asc" }],
      });
    const readSegment = (id: string) =>
      env.db.appointmentSeries.findUniqueOrThrow({ where: { id } });
    const edit = (
      id: string,
      changeScope: "all" | "following",
      offset: number,
      hour: number,
    ) =>
      office.json<{ id: string }>(
        "/api/calendar/series/occurrences/" + id,
        "PATCH",
        {
          scope: changeScope,
          expectedRevision: 0,
          schedule: {
            title,
            venueId: venue.id,
            startsAt: timeAt(offset, hour),
            endsAt: timeAt(offset, hour + 1),
          },
        },
      );
    const sibling = await edit(
      requireFixture(original.eventIds[2]),
      "following",
      14,
      11,
    );
    const forSegment = (rows: Awaited<ReturnType<typeof read>>, id: string) =>
      rows.filter(({ appointment }) => appointment.seriesId === id);
    const before = await read();
    const siblingBefore = forSegment(before, sibling.id);
    expect(
      siblingBefore.map(({ appointment }) =>
        appointment.startsAt.toISOString(),
      ),
    ).toEqual([timeAt(14, 11), timeAt(21, 11)]);
    const siblingRuleBefore = await readSegment(sibling.id);
    const anchorIndex = scope === "all" ? 0 : 1;
    const updated = await edit(
      requireFixture(original.eventIds[anchorIndex]),
      scope,
      anchorIndex * 7 + days,
      10,
    );
    const rows = await read();
    const active = rows.filter(({ archivedAt }) => !archivedAt);
    expect(active).toHaveLength(4);
    expect(
      forSegment(active, updated.id).map(({ appointment }) => ({
        slot: appointment.occurrenceDate?.toISOString().slice(0, 10),
        startsAt: appointment.startsAt.toISOString(),
      })),
    ).toEqual(
      (scope === "all" ? [days, 7 + days] : [7 + days]).map((offset) => ({
        slot: dateAt(offset),
        startsAt: timeAt(offset, 10),
      })),
    );
    expect((await readSegment(updated.id)).endsBefore).toEqual(
      new Date(dateAt(14 + days) + "T00:00:00Z"),
    );
    if (scope === "following") {
      expect(forSegment(active, original.id)).toEqual([before[0]]);
      expect((await readSegment(original.id)).endsBefore).toEqual(
        new Date(dateAt(7) + "T00:00:00Z"),
      );
    }
    const archivedIndex = scope === "all" && days > 0 ? 0 : 1;
    expect(rows.filter(({ archivedAt }) => archivedAt)).toMatchObject([
      {
        id: original.eventIds[archivedIndex],
        appointment: {
          archivedAt: expect.any(Date) as unknown,
          seriesId: original.id,
          occurrenceDate: new Date(dateAt(archivedIndex * 7) + "T00:00:00Z"),
        },
      },
    ]);
    expect(forSegment(rows, sibling.id)).toEqual(siblingBefore);
    expect(await readSegment(sibling.id)).toEqual(siblingRuleBefore);

    const queue = "gemeinde-calendar-series";
    const boss = new PgBoss(env.databaseUrl);
    await boss.start();
    try {
      for (let run = 0; run < 2; run++) {
        const id = await boss.send(queue);
        expect(id).toBeTruthy();
        await expect
          .poll(
            async () =>
              (await boss.findJobs(queue, { id: requireFixture(id) }))[0]
                ?.state,
            { timeout: 15000 },
          )
          .toBe("completed");
        expect(await read()).toEqual(rows);
      }
    } finally {
      await boss.stop();
    }
  },
);
