import { requireFixture } from "../../../tests/fixture";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PgBoss } from "pg-boss";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ADMIN, PASSWORD, startEnvironment } from "./environment";
import { mailText, matchingMail, messages } from "./mailbox";
let env: Awaited<ReturnType<typeof startEnvironment>>;
let office: ReturnType<typeof client>;
function client() {
  let cookie = "";
  async function call(
    path: string,
    method = "GET",
    body?: unknown,
    extra?: HeadersInit,
  ) {
    const headers = new Headers(extra);
    if (cookie) headers.set("cookie", cookie);
    const multipart = body instanceof FormData;
    if (body !== undefined && !multipart)
      headers.set("content-type", "application/json");
    const response = await fetch(env.url + path, {
      method,
      headers,
      body: multipart
        ? body
        : body === undefined
          ? undefined
          : JSON.stringify(body),
    });
    const session = response.headers.get("set-cookie");
    if (session?.startsWith("gemeinde_session="))
      cookie = session.split(";", 1)[0] ?? "";
    return response;
  }
  async function json<T>(
    path: string,
    method = "GET",
    body?: unknown,
  ): Promise<T> {
    const response = await call(path, method, body);
    const payload: unknown = await response.json();
    if (response.status === 500) console.error(env.logs());
    if (!response.ok)
      throw new Error(
        method +
          " " +
          path +
          " " +
          response.status +
          " " +
          JSON.stringify(payload),
      );
    return payload as T;
  }
  const add = <T extends { id: string } = { id: string }>(
    path: string,
    body: unknown,
  ) => json<T>(path, "POST", body);
  return { call, json, add };
}
async function login(email: string, password = PASSWORD, code?: string) {
  const browser = client();
  await browser.add("/api/auth/login", { email, password, code });
  return browser;
}
async function person(
  firstName: string,
  email = firstName.toLowerCase() + "@example.test",
  extra: object = {},
) {
  return office.add("/api/people", {
    firstName,
    lastName: "Integration",
    email,
    ...extra,
  });
}

beforeAll(async () => {
  env = await startEnvironment();
  office = await login(ADMIN);
});
afterAll(async () => {
  if (typeof env !== "undefined") await env.stop();
});
it("archives removed occurrences with deduplicated task and booker notices, audit and current-version delivery", async () => {
  const campus = await office.add("/api/admin/directory/campuses", {
    name: "Series regression",
  });
  const venue = await office.add("/api/venues", {
    name: "Series hall",
    room: "Saal",
    campusId: campus.id,
  });
  const group = await office.add("/api/event-groups", {
    name: "Series group",
    campusId: campus.id,
  });
  const startDate = new Date(Date.now() + 3 * 86400000)
    .toISOString()
    .slice(0, 10);
  const rule = {
    frequency: "weekly",
    interval: 1,
    weekdays: [new Date(startDate).getUTCDay() || 7],
    startDate,
    localTime: "10:00",
    durationMinutes: 60,
    count: 4,
  };
  const series = await office.add<{ id: string; eventIds: string[] }>(
    "/api/calendar/series",
    {
      title: "Archive series",
      eventGroupId: group.id,
      venueId: venue.id,
      rule,
    },
  );
  const task = await person("AgendaOnly");
  const booker = await person("DistinctBooker");
  const multiRole = await person("MultipleRoles");
  const removedId = requireFixture(series.eventIds[2]);
  const original = await env.db.event.findUniqueOrThrow({
    where: { id: removedId },
    include: { appointment: true },
  });
  await env.db.eventAgenda.create({
    data: {
      eventId: removedId,
      revision: 0,
      items: [
        {
          id: randomUUID(),
          title: "Welcome",
          duration: 5,
          notes: "",
          song: null,
          tasks: [
            { title: "One", personId: task.id },
            { title: "Two", personId: task.id },
            { title: "Sound check", personId: multiRole.id },
          ],
        },
      ],
    },
  });
  const resource = await env.db.resource.create({
    data: {
      name: "Projector",
      kind: "EQUIPMENT",
      mode: "DIRECT",
      campusId: campus.id,
    },
  });
  const booking = await env.db.booking.create({
    data: {
      resourceId: resource.id,
      eventId: removedId,
      appointmentId: original.appointmentId,
      startsAt: original.appointment.startsAt,
      endsAt: original.appointment.endsAt,
      status: "CONFIRMED",
      requestedById: booker.id,
    },
  });
  const multiRoleBooking = await env.db.booking.create({
    data: {
      resourceId: resource.id,
      eventId: removedId,
      appointmentId: original.appointmentId,
      startsAt: original.appointment.startsAt,
      endsAt: original.appointment.endsAt,
      status: "REQUESTED",
      requestedById: multiRole.id,
    },
  });
  const teamType = await env.db.groupType.findFirstOrThrow({
    where: { purpose: "TEAM" },
  });
  const team = await env.db.group.create({
    data: { name: "Series team", typeId: teamType.id, campusId: campus.id },
  });
  const category = await env.db.serviceCategory.create({
    data: { name: "Series services" },
  });
  const attemptIds: string[] = [];
  for (const name of ["Begrüßung", "Ton"]) {
    const service = await env.db.service.create({
      data: { name, teamId: team.id, categoryId: category.id },
    });
    const position = await env.db.position.create({
      data: {
        eventId: removedId,
        serviceId: service.id,
        number: 1,
        state: "ACCEPTED",
      },
    });
    const attempt = await env.db.assignmentAttempt.create({
      data: {
        positionId: position.id,
        personId: multiRole.id,
        state: "ACCEPTED",
        digest: randomUUID(),
        expiresAt: original.appointment.startsAt,
        reminderAt: original.appointment.startsAt,
      },
    });
    attemptIds.push(attempt.id);
  }
  const first = await office.json<{
    appointment: {
      title: string;
      venueId: string;
      startsAt: string;
      endsAt: string;
      revision: number;
    };
  }>("/api/events/" + series.eventIds[0]);
  const { title, venueId } = first.appointment;
  const startsAt = new Date(
    +new Date(first.appointment.startsAt) + 3600000,
  ).toISOString();
  const endsAt = new Date(
    +new Date(first.appointment.endsAt) + 3600000,
  ).toISOString();
  // Hold actual schedule notices until they become stale through archiving.
  env.smtp.blocked = true;
  await office.json(
    "/api/calendar/series/occurrences/" + series.eventIds[0],
    "PATCH",
    {
      scope: "all",
      expectedRevision: first.appointment.revision,
      schedule: { title, venueId, startsAt, endsAt },
    },
  );
  first.appointment.revision++;
  const preview = await office.json<{ tasks: { title: string }[] }>(
    "/api/events/" + series.eventIds[0] + "/preview-change",
    "POST",
    {
      scope: "all",
      schedule: { title, venueId, startsAt, endsAt },
      rule: { ...rule, count: 2 },
    },
  );
  expect(preview.tasks.map(({ title }) => title).sort()).toEqual([
    "One",
    "Sound check",
    "Two",
  ]);

  await office.json(
    "/api/calendar/series/occurrences/" + series.eventIds[0],
    "PATCH",
    {
      scope: "all",
      expectedRevision: first.appointment.revision,
      schedule: { title, venueId, startsAt, endsAt },
      rule: { ...rule, count: 2 },
    },
  );
  const removed = await env.db.event.findUniqueOrThrow({
    where: { id: removedId },
    include: { appointment: true },
  });
  expect(removed.archivedAt).not.toBeNull();
  expect(
    (await env.db.booking.findUniqueOrThrow({ where: { id: booking.id } }))
      .status,
  ).toBe("CANCELED");
  expect(
    (
      await env.db.booking.findUniqueOrThrow({
        where: { id: multiRoleBooking.id },
      })
    ).status,
  ).toBe("CANCELED");
  const notices = await env.db.changeNotice.findMany({
    where: { eventId: removedId, revision: removed.appointment.revision },
  });
  expect(notices).toHaveLength(1);
  expect(notices[0]).toMatchObject({
    revision: removed.appointment.revision,
    next: {
      archivedAt: requireFixture(removed.appointment.archivedAt).toISOString(),
    },
  });
  expect(
    await env.db.eventOutbox.findMany({
      where: { eventId: removedId, revision: removed.appointment.revision },
    }),
  ).toMatchObject([
    {
      name: "appointment.rescheduled.v1",
      revision: removed.appointment.revision,
      payload: {
        canceled: true,
        changeNoticeId: requireFixture(notices[0]).id,
      },
    },
  ]);
  env.smtp.blocked = false;
  for (const [id, email] of [
    [task.id, "agendaonly@example.test"],
    [booker.id, "distinctbooker@example.test"],
  ] as const) {
    const queued = await env.db.outboundMail.findMany({
      where: {
        key: `schedule-canceled:${removedId}:${removed.appointment.scheduleVersion}:${id}`,
      },
    });
    expect(queued).toHaveLength(1);
    await expect
      .poll(
        async () =>
          (
            await env.db.outboundMail.findUnique({
              where: {
                key: `schedule:${removedId}:${removed.appointment.scheduleVersion - 1}:${id}`,
              },
            })
          )?.canceledAt,
        { timeout: 30000 },
      )
      .toBeInstanceOf(Date);
    expect(
      await matchingMail(env.mailUrl, email, "Termin geändert: Archive series"),
    ).toHaveLength(0);
    expect(
      await mailText(env.mailUrl, email, "Termin abgesagt: Archive series"),
    ).toContain("abgesagt");
    expect(
      await matchingMail(env.mailUrl, email, "Termin abgesagt: Archive series"),
    ).toHaveLength(1);
  }
  expect(
    await env.db.assignmentAttempt.findMany({
      where: { id: { in: attemptIds } },
      select: { state: true },
    }),
  ).toEqual([{ state: "CANCELED" }, { state: "CANCELED" }]);
  const email = "multipleroles@example.test";
  const serviceCancellation = "Dienst abgesagt: Begrüßung, Ton";
  const groupedKey = "service-canceled:" + attemptIds.sort().join(":");
  expect(
    await env.db.outboundMail.findMany({
      where: {
        key: {
          in: [groupedKey, ...attemptIds.map((id) => "service-canceled:" + id)],
        },
      },
      select: { key: true },
    }),
  ).toEqual([{ key: groupedKey }]);
  const text = await mailText(env.mailUrl, email, serviceCancellation);
  await expect
    .poll(
      async () =>
        (await messages(env.mailUrl))
          .filter(
            ({ To, Subject }) =>
              To.some(({ Address }) => Address === email) &&
              Subject.includes("abgesagt:"),
          )
          .map(({ Subject }) => Subject)
          .sort(),
      { timeout: 30000 },
    )
    .toEqual([serviceCancellation]);
  expect(text).toContain("Begrüßung");
  expect(text).toContain("Ton");
  expect(
    await env.db.outboundMail.findUnique({
      where: {
        key: `schedule-canceled:${removedId}:${removed.appointment.scheduleVersion}:${multiRole.id}`,
      },
    }),
  ).toBeNull();
  await expect
    .poll(
      async () =>
        (
          await env.db.outboundMail.findUnique({
            where: { key: groupedKey },
          })
        )?.sentAt,
    )
    .toBeInstanceOf(Date);
});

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
    const today = new Date();
    const dates = (days: number) =>
      new Date(+today + days * 86400000).toISOString().slice(0, 10);
    const daysUntilFirstSunday = ((7 - today.getUTCDay()) % 7) + 7;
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
    const today = new Date();
    const firstSunday = ((7 - today.getUTCDay()) % 7) + 7;
    const dateAt = (offset: number) =>
      new Date(+today + (firstSunday + offset) * 86400000)
        .toISOString()
        .slice(0, 10);
    const berlinTime = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Europe/Berlin",
      hour: "2-digit",
      minute: "2-digit",
    });
    const timeAt = (offset: number, hour: number) => {
      const date = new Date(`${dateAt(offset)}T12:00:00Z`);
      date.setUTCHours(hour + 12 - Number(berlinTime.format(date).slice(0, 2)));
      return date.toISOString();
    };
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

it("delivers the pending reschedule after a rename and repeated unchanged series edits", async () => {
  const title = "Pending series notice";
  const campus = await office.add("/api/admin/directory/campuses", {
    name: title,
  });
  const group = await office.add("/api/event-groups", {
    name: title,
    campusId: campus.id,
  });
  const venue = await office.add("/api/venues", {
    name: title,
    room: "Saal",
    campusId: campus.id,
  });
  const start = new Date(Date.now() + 3 * 86400000);
  const { eventIds } = await office.add<{ id: string; eventIds: string[] }>(
    "/api/calendar/series",
    {
      title,
      eventGroupId: group.id,
      venueId: venue.id,
      rule: {
        frequency: "weekly",
        interval: 1,
        weekdays: [start.getUTCDay() || 7],
        startDate: start.toISOString().slice(0, 10),
        localTime: "10:00",
        durationMinutes: 60,
        count: 2,
      },
    },
  );
  const [eventId] = eventIds;
  if (!eventId) throw new Error("Missing series occurrence");
  const email = "pending-series@example.test";
  const task = await person("Pending series", email);
  await env.db.eventAgenda.create({
    data: {
      eventId,
      revision: 0,
      items: [
        {
          id: randomUUID(),
          title: "Welcome",
          duration: 5,
          notes: "",
          song: null,
          tasks: [{ title: "Welcome", personId: task.id }],
        },
      ],
    },
  });
  const read = async () =>
    (
      await env.db.event.findUniqueOrThrow({
        where: { id: eventId },
        include: { appointment: true },
      })
    ).appointment;
  const before = await read();
  const ical = async () =>
    (await office.call("/api/events/" + eventId + "/calendar.ics")).text();
  const originalCalendar = await ical();
  const move = (date: Date) => new Date(+date + 3600000).toISOString();
  const schedule = {
    title,
    venueId: venue.id,
    startsAt: move(before.startsAt),
    endsAt: move(before.endsAt),
  };
  const path = "/api/calendar/series/occurrences/" + eventId;
  const edit = (revision: number) =>
    office.json(path, "PATCH", {
      scope: "all",
      schedule,
      expectedRevision: revision,
    });
  const refused = env.smtp.refused;
  let moved;
  let renamed;
  env.smtp.blocked = true;
  try {
    await edit(before.revision);
    moved = await read();
    expect(moved.scheduleVersion).toBe(before.scheduleVersion + 1);
    expect(await ical()).toContain("SEQUENCE:" + moved.revision);
    await expect
      .poll(() => env.smtp.refused, { timeout: 15000 })
      .toBeGreaterThan(refused);
    schedule.title = "Renamed series";
    await edit(moved.revision);
    renamed = await read();
    expect(renamed.revision).toBeGreaterThan(moved.revision);
    expect(
      (
        await office.call(path, "PATCH", {
          scope: "all",
          schedule: { ...schedule, title: "Stale edit" },
          expectedRevision: moved.revision,
        })
      ).status,
    ).toBe(409);
    await edit(renamed.revision);
    await edit((await read()).revision);
    expect(
      await matchingMail(env.mailUrl, email, "Termin geändert: " + title),
    ).toHaveLength(0);
  } finally {
    env.smtp.blocked = false;
  }
  const key = `schedule:${eventId}:${moved.scheduleVersion}:${task.id}`;
  const delivery = () =>
    env.db.outboundMail.findUniqueOrThrow({ where: { key } });
  await expect
    .poll(
      async () => {
        const { sentAt, canceledAt } = await delivery();
        if (canceledAt) return "canceled";
        return sentAt ? "sent" : "pending";
      },
      { timeout: 30000 },
    )
    .toBe("sent");
  expect(
    await matchingMail(env.mailUrl, email, "Termin geändert: " + title),
  ).toHaveLength(1);
  expect(
    await env.db.outboundMail.count({
      where: {
        key: { startsWith: `schedule:${eventId}:`, endsWith: ":" + task.id },
      },
    }),
  ).toBe(1);

  const current = await read();
  expect(renamed.scheduleVersion).toBe(moved.scheduleVersion);
  expect(current.scheduleVersion).toBe(moved.scheduleVersion);
  expect(current.title).toBe(schedule.title);
  expect(
    await env.db.changeNotice.findMany({
      where: { eventId },
      select: { revision: true },
    }),
  ).toEqual([{ revision: moved.revision }]);
  const calendar = await ical();
  expect(calendar.match(/^UID:.*$/m)?.[0]).toBe(
    originalCalendar.match(/^UID:.*$/m)?.[0],
  );
  expect(calendar).toContain("SUMMARY:Renamed series");
  expect(calendar).toContain("SEQUENCE:" + current.revision);
});
