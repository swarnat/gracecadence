import { requireFixture } from "../../../tests/fixture";
import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { mailText, mailsTo, matchingMail } from "./mailbox";
import { apiTest } from "./support/api";
import { dayAfter } from "./support/dates";
import { dayIndex } from "../../web/src/date";

const { env, office, person } = apiTest();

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
  const startDate = dayAfter(3);
  const rule = {
    frequency: "weekly",
    interval: 1,
    weekdays: [dayIndex(startDate) + 1],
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
  await env.smtp.block(true);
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
  await env.smtp.block(false);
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
        (await mailsTo(env.mailUrl, email))
          .filter(({ Subject }) => Subject.includes("abgesagt:"))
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
  const start = dayAfter(3);
  const { eventIds } = await office.add<{ id: string; eventIds: string[] }>(
    "/api/calendar/series",
    {
      title,
      eventGroupId: group.id,
      venueId: venue.id,
      rule: {
        frequency: "weekly",
        interval: 1,
        weekdays: [dayIndex(start) + 1],
        startDate: start,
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
  const refused = await env.smtp.refused();
  let moved;
  let renamed;
  await env.smtp.block(true);
  try {
    await edit(before.revision);
    moved = await read();
    expect(moved.scheduleVersion).toBe(before.scheduleVersion + 1);
    expect(await ical()).toContain("SEQUENCE:" + moved.revision);
    await expect
      .poll(() => env.smtp.refused(), { timeout: 15000 })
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
    await env.smtp.block(false);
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
