import { requireFixture } from "../../../tests/fixture";
import { describe, expect, it } from "vitest";
import { futureStart, futureEnd } from "./support/dates";
import { apiTest } from "./support/api";

const { env, office, client, login, person, group, member, grant, invite } =
  apiTest();

describe("Veranstaltungen und Einzeltermine", () => {
  it("schützt Event- und Einzeltermin-Commands nach Eventgruppe und Standort", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Command-Standort",
    });
    const otherCampus = await office.add("/api/admin/directory/campuses", {
      name: "Anderer Command-Standort",
    });
    const permitted = await office.add("/api/event-groups", {
      name: "Command-Gruppe",
      campusId: campus.id,
    });
    const excluded = await office.add("/api/event-groups", {
      name: "Andere Command-Gruppe",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Command-Raum",
      campusId: campus.id,
      room: "Saal",
    });
    const otherVenue = await office.add("/api/venues", {
      name: "Anderer Command-Raum",
      campusId: otherCampus.id,
      room: "Saal",
    });
    const scheduler = await person("Terminplanung");
    const editors = await group("Terminplanungsrechte", "USER");
    await member(editors.id, scheduler.id, requireFixture(editors.roles[0]).id);
    await grant(editors.id, "event.edit", "EVENT_GROUP", permitted.id);
    await grant(editors.id, "calendar.edit", "CAMPUS", campus.id);
    await grant(editors.id, "calendar.read", "CAMPUS", campus.id);
    await invite(scheduler.id, "terminplanung@example.test");
    const planner = await login("terminplanung@example.test");
    expect(await planner.json("/api/directory")).toMatchObject({
      campuses: [{ id: campus.id }],
      statuses: [],
    });
    const campusRoute = "/api/admin/directory/campuses/" + campus.id;
    expect((await planner.call("/api/admin/directory/campuses")).status).toBe(
      403,
    );
    expect(
      (await office.call(campusRoute, "PATCH", { archived: true })).status,
    ).toBe(409);
    expect(
      await env.db.campus.findUnique({ where: { id: campus.id } }),
    ).toMatchObject({ archivedAt: null });
    const schedule = {
      title: "Command-Event",
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    };

    expect(
      (
        await planner.call("/api/events", "POST", {
          ...schedule,
          eventGroupId: excluded.id,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await planner.call("/api/events", "POST", {
          ...schedule,
          eventGroupId: permitted.id,
          venueId: otherVenue.id,
        })
      ).status,
    ).toBe(404);
    const invalid = await planner.call("/api/events", "POST", {
      ...schedule,
      eventGroupId: permitted.id,
      endsAt: futureStart,
    });
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({
      error: { message: "Das Ende muss nach dem Beginn liegen." },
    });

    const outside = await office.add<{
      id: string;
      appointment: { id: string };
    }>("/api/events", {
      ...schedule,
      eventGroupId: excluded.id,
    });
    const unauthorized = "/api/events/" + outside.id;
    expect((await planner.call(unauthorized, "PATCH", schedule)).status).toBe(
      403,
    );
    expect(
      (await planner.call(unauthorized + "/archive", "PATCH")).status,
    ).toBe(403);

    const event = await planner.add("/api/events", {
      ...schedule,
      eventGroupId: permitted.id,
    });
    const route = "/api/events/" + event.id;
    const period = new URLSearchParams({ from: futureStart, to: futureEnd });
    expect(await planner.json("/api/events?" + period.toString())).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: event.id, canOpen: true }),
        expect.objectContaining({ id: outside.id, canOpen: false }),
      ]),
    );
    expect((await planner.call(unauthorized)).status).toBe(403);
    expect(await planner.json(route)).toMatchObject({
      id: event.id,
      positions: [],
    });
    expect(
      await planner.json("/api/venues?eventGroupId=" + permitted.id),
    ).toEqual([expect.objectContaining({ id: venue.id })]);
    expect(
      (await planner.call("/api/venues?eventGroupId=" + excluded.id)).status,
    ).toBe(403);
    const invalidPeriod = new URLSearchParams({
      from: futureEnd,
      to: futureStart,
    });
    expect(
      (
        await planner.call(
          "/api/appointments?" +
            invalidPeriod.toString() +
            "&eventGroupId=" +
            permitted.id,
        )
      ).status,
    ).toBe(400);

    const groupRoute = "/api/event-groups/" + permitted.id;
    expect(
      (await office.call(groupRoute + "/archive", "PATCH", { archived: true }))
        .status,
    ).toBe(409);
    expect(
      (
        await office.call(groupRoute, "PATCH", {
          name: "Verwendete Gruppe",
          campusId: otherCampus.id,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await office.call("/api/venues/" + venue.id, "PATCH", {
          name: "Verwendeter Ort",
          campusId: otherCampus.id,
          room: "Saal",
        })
      ).status,
    ).toBe(409);
    expect(
      await planner.json(route, "PATCH", {
        ...schedule,
        title: "Command-Event umbenannt",
      }),
    ).toMatchObject({
      appointment: { title: "Command-Event umbenannt", scheduleVersion: 0 },
    });
    expect(await planner.json(route + "/archive", "PATCH")).toEqual({
      ok: true,
    });
    expect((await planner.call(route)).status).toBe(404);
    expect((await planner.call(route, "PATCH", schedule)).status).toBe(404);
    const archived = await env.db.event.findUniqueOrThrow({
      where: { id: event.id },
      include: { appointment: true },
    });
    expect(archived.archivedAt).toBeInstanceOf(Date);
    expect(archived.appointment.archivedAt).toEqual(archived.archivedAt);

    expect(
      await office.json(groupRoute + "/archive", "PATCH", { archived: true }),
    ).toMatchObject({
      id: permitted.id,
      archivedAt: expect.any(String) as unknown,
    });
    expect(
      (await planner.call("/api/venues?eventGroupId=" + permitted.id)).status,
    ).toBe(404);
    expect(
      await office.json(groupRoute + "/archive", "PATCH", { archived: false }),
    ).toMatchObject({
      id: permitted.id,
      archivedAt: null,
    });
    expect(await planner.json("/api/event-groups")).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: permitted.id })]),
    );

    const standalone = await planner.add("/api/appointments", schedule);
    const appointmentRoute = "/api/appointments/" + standalone.id;
    const otherSchedule = { ...schedule, venueId: otherVenue.id };
    const outsideAppointment = await office.add(
      "/api/appointments",
      otherSchedule,
    );
    expect(
      await planner.json("/api/appointments?" + period.toString()),
    ).toEqual([expect.objectContaining({ id: standalone.id })]);
    expect(
      await planner.json(
        "/api/appointments?" +
          period.toString() +
          "&eventGroupId=" +
          permitted.id,
      ),
    ).toEqual([]);
    expect(
      (await planner.call("/api/appointments", "POST", otherSchedule)).status,
    ).toBe(403);
    expect(
      (await planner.call(appointmentRoute, "PATCH", otherSchedule)).status,
    ).toBe(403);
    expect(
      (
        await planner.call(
          "/api/appointments/" + outsideAppointment.id,
          "PATCH",
          schedule,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await planner.call(
          "/api/appointments/" + outside.appointment.id + "/archive",
          "PATCH",
        )
      ).status,
    ).toBe(404);
    expect(
      await planner.json(appointmentRoute, "PATCH", {
        ...schedule,
        title: "Einzeltermin umbenannt",
      }),
    ).toMatchObject({
      title: "Einzeltermin umbenannt",
      canEdit: true,
    });
    expect(await planner.json(appointmentRoute + "/archive", "PATCH")).toEqual({
      ok: true,
    });
    expect(
      (await planner.call(appointmentRoute, "PATCH", schedule)).status,
    ).toBe(404);
  });

  it("erzeugt vier Events mit Dienstbedarf, Veranstaltungstyp und Ressourcen aus einer Vorlage", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Vorlagenstandort",
    });
    const other = await office.add("/api/admin/directory/campuses", {
      name: "Fremder Vorlagenstandort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Vorlagen-Eventgruppe",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Vorlagensaal",
      room: "Saal",
      campusId: campus.id,
    });
    const type = await office.add("/api/event-types", {
      name: "Gottesdiensttyp",
      entryLabel: "Eintrag",
      eventFields: [],
      entryFields: [],
    });
    const category = await office.add("/api/service-categories", {
      name: "Vorlagendienste",
    });
    const team = await group("Vorlagenteam", "TEAM", { campusId: campus.id });
    const foreignTeam = await group("Fremdes Vorlagenteam", "TEAM", {
      campusId: other.id,
    });
    const service = await office.add("/api/services", {
      name: "Begrüßung Vorlage",
      teamId: team.id,
      categoryId: category.id,
    });
    const foreign = await office.add("/api/services", {
      name: "Fremde Begrüßung",
      teamId: foreignTeam.id,
      categoryId: category.id,
    });
    const resource = await office.add("/api/resources", {
      name: "Tontechnik",
      campusId: campus.id,
      kind: "EQUIPMENT",
      mode: "DIRECT",
      approvalGroupId: null,
      venueId: null,
    });
    const path = "/api/event-groups/" + eventGroup.id + "/templates";
    const input = {
      name: "Sonntagsgottesdienst",
      eventTypeId: type.id,
      venueId: venue.id,
      durationMinutes: 75,
      services: [{ serviceId: service.id, count: 2 }],
      resourceIds: [resource.id],
    };
    expect((await client().call(path)).status).toBe(401);
    expect(
      (
        await office.call(path, "POST", {
          ...input,
          services: [{ serviceId: foreign.id, count: 1 }],
        })
      ).status,
    ).toBe(404);
    const template = await office.add(path, input);
    const startDate = new Date(Date.now() + 86400000 * 7)
      .toISOString()
      .slice(0, 10);
    const body = {
      title: input.name,
      eventGroupId: eventGroup.id,
      venueId: venue.id,
      templateId: template.id,
      rule: {
        frequency: "weekly",
        interval: 1,
        weekdays: [7],
        count: 4,
        localTime: "10:00",
        durationMinutes: 75,
        startDate,
      },
    };
    const series = await office.add<{ id: string; eventIds: string[] }>(
      "/api/calendar/series",
      body,
    );
    expect(series.eventIds).toHaveLength(4);
    for (const id of series.eventIds) {
      const event = await office.json<{
        positions: { state: string; service: { id: string } }[];
      }>("/api/events/" + id);
      expect(
        event.positions.map(({ state, service }) => [state, service.id]),
      ).toEqual([
        ["OPEN", service.id],
        ["OPEN", service.id],
      ]);
      expect(
        await env.db.eventCustomData.findUnique({ where: { eventId: id } }),
      ).toMatchObject({ typeId: type.id });
      expect(
        await env.db.booking.findFirst({
          where: { eventId: id, resourceId: resource.id },
        }),
      ).toMatchObject({ status: "REQUESTED" });
    }
    await office.json(path + "/" + template.id, "PATCH", {
      ...input,
      services: [{ serviceId: service.id, count: 1 }],
    });
    expect(
      await env.db.position.count({
        where: { eventId: { in: series.eventIds } },
      }),
    ).toBe(8);
    await office.json(path + "/" + template.id + "/archive", "PATCH");
    expect(
      (await office.call("/api/calendar/series", "POST", body)).status,
    ).toBe(404);
  });
});
