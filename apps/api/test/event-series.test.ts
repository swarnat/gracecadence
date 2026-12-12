import { requireFixture } from "../../../tests/fixture";
import { describe, expect, it } from "vitest";
import { apiTest } from "./support/api";

const { env, office, login, person, group, member, grant, invite } = apiTest();

describe("Serientermine", () => {
  it("materialisiert und teilt geschützte Serientermine über REST", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Serienstandort",
    });
    const a = await office.add("/api/event-groups", {
      name: "Sonntagsserie",
      campusId: campus.id,
    });
    const b = await office.add("/api/event-groups", {
      name: "Fremde Seriengruppe",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Seriensaal",
      room: "Saal",
      campusId: campus.id,
    });
    const archived = await env.db.venue.create({
      data: {
        name: "Archivierter Serienort",
        campusId: campus.id,
        archivedAt: new Date(),
      },
    });
    const scope = await group("Serienplanungstest", "USER");
    const planner = await person("Serienplanungstest");
    await member(scope.id, planner.id, requireFixture(scope.roles[0]).id);
    await invite(planner.id, "serienplanungstest@example.test");
    const browser = await login("serienplanungstest@example.test");
    const startDate = new Date(Date.now() + 86400000 * 7)
      .toISOString()
      .slice(0, 10);
    const rule = {
      frequency: "weekly",
      interval: 1,
      weekdays: [7],
      count: 4,
      localTime: "10:00",
      durationMinutes: 60,
      startDate,
    };
    const input = {
      title: "Seriengottesdienst",
      venueId: venue.id,
      eventGroupId: a.id,
      rule,
    };
    const route = "/api/calendar/series";
    expect((await browser.call(route, "POST", input)).status).toBe(403);
    await grant(scope.id, "calendar.edit", "EVENT_GROUP", b.id);
    expect((await browser.call(route, "POST", input)).status).toBe(403);
    expect(
      (await office.call(route, "POST", { ...input, venueId: archived.id }))
        .status,
    ).toBe(404);
    const series = await office.add<{ id: string; eventIds: string[] }>(
      route,
      input,
    );
    expect(series.eventIds).toHaveLength(4);
    const third = await office.json<{
      appointment: {
        startsAt: string;
        endsAt: string;
        revision: number;
        seriesId: string;
      };
    }>("/api/events/" + series.eventIds[2]);
    expect(third.appointment.seriesId).toBe(series.id);
    const schedule = {
      title: input.title,
      venueId: venue.id,
      startsAt: new Date(
        +new Date(third.appointment.startsAt) + 3600000,
      ).toISOString(),
      endsAt: new Date(
        +new Date(third.appointment.endsAt) + 3600000,
      ).toISOString(),
    };
    const updateRoute = route + "/occurrences/" + series.eventIds[2];
    const update = {
      schedule,
      scope: "following",
      expectedRevision: third.appointment.revision,
    };
    expect((await browser.call(updateRoute, "PATCH", update)).status).toBe(403);
    const next = await office.json<{ id: string; eventIds: string[] }>(
      updateRoute,
      "PATCH",
      update,
    );
    expect(next.id).not.toBe(series.id);
    expect(next.eventIds).toEqual(series.eventIds.slice(2));
    expect(
      await office.json("/api/events/" + series.eventIds[2]),
    ).toMatchObject({
      appointment: { startsAt: schedule.startsAt, seriesId: next.id },
    });
    expect((await office.call(updateRoute, "PATCH", update)).status).toBe(409);
  });

  it("erlaubt Serienänderungen mit archiviertem Ort innerhalb des berechtigten Standorts", async () => {
    const title = "Series at an archived venue";
    const campus = await office.add("/api/admin/directory/campuses", {
      name: title,
    });
    const foreign = await office.add("/api/admin/directory/campuses", {
      name: "Foreign venue campus",
    });
    const groupA = await office.add("/api/event-groups", {
      name: title,
      campusId: campus.id,
    });
    const groupB = await office.add("/api/event-groups", {
      name: "Other group",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: title,
      room: "Saal",
      campusId: campus.id,
    });
    const otherArchived = await env.db.venue.create({
      data: {
        name: "Other archived venue",
        campusId: campus.id,
        archivedAt: new Date(),
      },
    });
    const foreignVenue = await office.add("/api/venues", {
      name: "Foreign venue",
      room: "Saal",
      campusId: foreign.id,
    });
    const start = new Date(Date.now() + 3 * 86400000);
    const input = {
      title,
      eventGroupId: groupA.id,
      venueId: venue.id,
      rule: {
        frequency: "weekly",
        interval: 1,
        weekdays: [start.getUTCDay() || 7],
        startDate: start.toISOString().slice(0, 10),
        localTime: "10:00",
        durationMinutes: 60,
        count: 4,
      },
    };
    const route = "/api/calendar/series";
    const series = await office.add<{ id: string; eventIds: string[] }>(
      route,
      input,
    );
    const [first, second, third] = series.eventIds;
    if (!first || !second || !third)
      throw new Error("Missing series occurrences");
    await env.db.venue.update({
      where: { id: venue.id },
      data: { archivedAt: new Date() },
    });
    expect((await office.call(route, "POST", input)).status).toBe(404);

    const editorGroup = await group("Archived venue editors", "USER");
    const email = "archived-venue-editor@example.test";
    const editor = await person("Archived venue editor", email);
    const [role] = editorGroup.roles;
    if (!role) throw new Error("Missing editor role");
    await member(editorGroup.id, editor.id, role.id);
    await invite(editor.id, email);
    const browser = await login(email);
    const read = async (id: string) =>
      (
        await env.db.event.findUniqueOrThrow({
          where: { id },
          include: { appointment: true },
        })
      ).appointment;
    const command = async (
      id: string,
      scope: "single" | "following" | "all",
      minutes: number,
    ) => {
      const current = await read(id);
      const shift = (date: Date) =>
        new Date(+date + minutes * 60000).toISOString();
      return {
        scope,
        expectedRevision: current.revision,
        schedule: {
          title: "Edited " + scope,
          venueId: current.venueId,
          startsAt: shift(current.startsAt),
          endsAt: shift(current.endsAt),
        },
      };
    };
    const occurrence = (id: string) => route + "/occurrences/" + id;
    const all = await command(first, "all", 0);
    expect((await browser.call(occurrence(first), "PATCH", all)).status).toBe(
      403,
    );
    await grant(editorGroup.id, "calendar.edit", "EVENT_GROUP", groupB.id);
    expect((await browser.call(occurrence(first), "PATCH", all)).status).toBe(
      403,
    );
    await grant(editorGroup.id, "calendar.edit", "EVENT_GROUP", groupA.id);
    for (const venueId of [otherArchived.id, foreignVenue.id])
      expect(
        (
          await browser.call(occurrence(first), "PATCH", {
            ...all,
            schedule: { ...all.schedule, venueId },
          })
        ).status,
      ).toBe(404);
    await browser.json(occurrence(first), "PATCH", all);
    expect(await read(third)).toMatchObject({
      title: "Edited all",
      venueId: venue.id,
    });
    const following = await command(second, "following", 30);
    const preview = await browser.json<{ revision: number }>(
      "/api/events/" + second + "/preview-change",
      "POST",
      { scope: following.scope, schedule: following.schedule },
    );
    expect(preview.revision).toBe(following.expectedRevision);
    await browser.json(occurrence(second), "PATCH", following);
    expect(await read(first)).toMatchObject({
      title: "Edited all",
      venueId: venue.id,
    });
    expect(await read(second)).toMatchObject({
      title: "Edited following",
      venueId: venue.id,
      startsAt: new Date(following.schedule.startsAt),
    });
    const single = await command(third, "single", 30);
    await browser.json(occurrence(third), "PATCH", single);
    expect(await read(third)).toMatchObject({
      title: "Edited single",
      venueId: venue.id,
      detached: true,
      startsAt: new Date(single.schedule.startsAt),
    });
  });
});
