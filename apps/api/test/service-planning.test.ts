import { requireFixture } from "../../../tests/fixture";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { mailText, matchingMail } from "./mailbox";
import { today, futureStart, futureEnd } from "./support/dates";
import { tokenFrom } from "./support/http-client";
import { apiTest } from "./support/api";

const { env, office, client, login, person, group, member, grant, invite } =
  apiTest();

describe("Dienstplanung", () => {
  it("schützt vertrauliche Abwesenheitsgründe und sortiert Dienstkandidaten nach Verfügbarkeit", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Abwesenheitsstandort",
    });
    const another = await office.add("/api/admin/directory/campuses", {
      name: "Anderer Abwesenheitsstandort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Abwesenheitsgruppe",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Abwesenheitssaal",
      room: "Saal",
      campusId: campus.id,
    });
    const team = await group("Abwesenheitsteam", "TEAM", {
      campusId: campus.id,
    });
    const category = await office.add("/api/service-categories", {
      name: "Abwesenheitsdienste",
    });
    const service = await office.add("/api/services", {
      name: "Ton Abwesenheiten",
      teamId: team.id,
      categoryId: category.id,
    });
    const anna = await person("AbwesenheitAnna", undefined, {
      campusId: campus.id,
    });
    const bella = await person("AbwesenheitBella", undefined, {
      campusId: campus.id,
    });
    const planner = await person("AbwesenheitLeitung");
    for (const candidate of [anna, bella])
      await member(team.id, candidate.id, requireFixture(team.roles[1]).id);
    const planners = await group("Abwesenheitstest-Rechte", "USER");
    await member(planners.id, planner.id, requireFixture(planners.roles[0]).id);
    await invite(anna.id, "abwesenheitanna@example.test");
    await invite(planner.id, "abwesenheitleitung@example.test");
    const owner = await login("abwesenheitanna@example.test");
    const lead = await login("abwesenheitleitung@example.test");
    const route = "/api/people/" + anna.id + "/absences";
    const range = {
      from: today,
      through: new Date(futureEnd).toISOString().slice(0, 10),
      reason: "Vertraulich",
    };
    expect((await lead.call(route, "POST", range)).status).toBe(403);
    await grant(planners.id, "absence.edit", "CAMPUS", another.id);
    expect((await lead.call(route)).status).toBe(403);
    const absence = await owner.add(route, range);
    expect(await owner.json(route)).toMatchObject([{ reason: "Vertraulich" }]);
    await grant(planners.id, "absence.edit", "GROUP", team.id);
    expect(await lead.json(route)).toMatchObject([{ reason: null }]);
    expect(
      (await lead.call(route + "/" + absence.id, "PATCH", range)).status,
    ).toBe(403);
    await grant(planners.id, "person.read", "GROUP", team.id, 4);
    expect(await lead.json(route)).toMatchObject([{ reason: "Vertraulich" }]);

    await owner.json("/api/my-services/preferences/" + service.id, "PUT", {
      preference: "PREFERRED",
      monthlyLimit: 2,
    });
    const event = await office.add("/api/events", {
      title: "Kandidaten mit Abwesenheit",
      eventGroupId: eventGroup.id,
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    });
    await office.json("/api/events/" + event.id + "/demand", "PATCH", {
      serviceId: service.id,
      count: 1,
    });
    const position = await env.db.position.findFirstOrThrow({
      where: { eventId: event.id },
    });
    const candidates = await office.json(
      "/api/positions/" + position.id + "/candidates",
    );
    expect(candidates).toMatchObject([
      { id: bella.id, absent: false, acceptedLastEightWeeks: 0 },
      {
        id: anna.id,
        absent: true,
        preference: "PREFERRED",
        monthlyLimit: 2,
        acceptedLastEightWeeks: 0,
      },
    ]);
    await office.add("/api/positions/" + position.id + "/request", {
      personId: anna.id,
    });
    await lead.json(route + "/" + absence.id, "DELETE");
    expect(await owner.json(route)).toEqual([]);
  });

  it("zeigt Raumkonflikte und verschickt je betroffener Person eine Änderungsmail mit neuer Bestätigung", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Verlegungsstandort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Verlegungsgruppe",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Alter Saal",
      campusId: campus.id,
      room: "Saal",
    });
    const house = await office.add("/api/venues", {
      name: "Neues Gemeindehaus",
      campusId: campus.id,
      room: "Haus",
    });
    const room = await office.add("/api/resources", {
      name: "Neuer Hausraum",
      campusId: campus.id,
      kind: "ROOM",
      mode: "DIRECT",
      approvalGroupId: null,
      venueId: house.id,
    });
    const team = await group("Verlegungsteam", "TEAM", { campusId: campus.id });
    const category = await office.add("/api/service-categories", {
      name: "Verlegungsdienste",
    });
    const service = await office.add("/api/services", {
      name: "Verlegung Ton",
      teamId: team.id,
      categoryId: category.id,
    });
    const volunteer = await person("VerlegungPerson");
    await member(team.id, volunteer.id, requireFixture(team.roles[1]).id);
    const old = {
      title: "Verlegtes Event",
      startsAt: futureStart,
      endsAt: futureEnd,
      venueId: venue.id,
    };
    const event = await office.add("/api/events", {
      ...old,
      eventGroupId: eventGroup.id,
    });
    const input = {
      ...old,
      venueId: house.id,
      startsAt: new Date(+new Date(futureStart) + 3600000).toISOString(),
      endsAt: new Date(+new Date(futureEnd) + 3600000).toISOString(),
    };
    await office.add("/api/resources/bookings", {
      resourceId: room.id,
      purpose: "Belegung",
      startsAt: input.startsAt,
      endsAt: input.endsAt,
    });
    await office.json("/api/events/" + event.id + "/demand", "PATCH", {
      serviceId: service.id,
      count: 1,
    });
    const position = await env.db.position.findFirstOrThrow({
      where: { eventId: event.id },
    });
    await office.add("/api/positions/" + position.id + "/request", {
      personId: volunteer.id,
    });
    const token = tokenFrom(
      await mailText(
        env.mailUrl,
        "verlegungperson@example.test",
        "Dienstanfrage: Verlegung Ton",
      ),
    );
    await client().json("/api/service-link/answer", "POST", {
      token,
      answer: "ACCEPTED",
    });
    await office.json("/api/events/" + event.id + "/agenda", "PATCH", {
      revision: 0,
      items: [
        {
          id: randomUUID(),
          title: "Einlass",
          duration: 5,
          notes: "",
          tasks: [{ title: "Einlass", personId: volunteer.id }],
          song: null,
        },
      ],
    });

    const previewPath = "/api/events/" + event.id + "/preview-change";
    const changePath = "/api/events/" + event.id + "/change";
    expect(
      (await client().call(previewPath, "POST", { schedule: input })).status,
    ).toBe(401);
    const preview = await office.json<{ revision: number }>(
      previewPath,
      "POST",
      { schedule: input },
    );
    expect(preview).toMatchObject({
      revision: 0,
      bookings: expect.arrayContaining([
        expect.objectContaining({ resourceId: room.id, conflict: true }),
      ]) as unknown,
      assignments: expect.arrayContaining([
        expect.objectContaining({ state: "ACCEPTED" }),
      ]) as unknown,
      tasks: expect.arrayContaining([
        expect.objectContaining({ title: "Einlass" }),
      ]) as unknown,
    });
    const change = {
      schedule: input,
      expectedRevision: preview.revision,
      reconfirm: true,
    };
    expect(await office.json(changePath, "PATCH", change)).toMatchObject({
      appointment: { venueId: house.id, revision: 1 },
    });
    expect((await office.call(changePath, "PATCH", change)).status).toBe(409);
    expect(
      await env.db.booking.findFirst({
        where: { eventId: event.id, resourceId: room.id },
      }),
    ).toMatchObject({ status: "REQUESTED" });
    expect(
      await env.db.position.findUnique({ where: { id: position.id } }),
    ).toMatchObject({ state: "RECONFIRM_PENDING" });
    const freshToken = tokenFrom(
      await mailText(
        env.mailUrl,
        "verlegungperson@example.test",
        "Termin geändert: Verlegtes Event",
      ),
    );
    expect(freshToken).not.toBe(token);
    expect(
      await matchingMail(
        env.mailUrl,
        "verlegungperson@example.test",
        "Termin geändert: Verlegtes Event",
      ),
    ).toHaveLength(1);
    await client().json("/api/service-link/answer", "POST", {
      token: freshToken,
      answer: "DECLINED",
    });
    expect(
      await env.db.position.findUnique({ where: { id: position.id } }),
    ).toMatchObject({ state: "OPEN" });
  });

  it("tauscht einen Dienst mit Teamprüfung, einmaligem Antwortlink und Leitungsfreigabe", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Tauschstandort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Diensttauschgruppe",
      campusId: campus.id,
      swapNeedsApproval: true,
    });
    const venue = await office.add("/api/venues", {
      name: "Tauschsaal",
      campusId: campus.id,
      room: "Saal",
    });
    const team = await group("Tauschteam", "TEAM", { campusId: campus.id });
    const grants = await group("Tauschrechte", "USER");
    const category = await office.add("/api/service-categories", {
      name: "Tauschdienste",
    });
    const service = await office.add("/api/services", {
      name: "Tauschbegrüßung",
      teamId: team.id,
      categoryId: category.id,
    });
    const original = await person("TauschOriginal");
    const replacement = await person("TauschErsatz");
    const outsider = await person("TauschFremd");
    for (const candidate of [original, replacement])
      await member(team.id, candidate.id, requireFixture(team.roles[1]).id);
    await member(grants.id, original.id, requireFixture(grants.roles[0]).id);
    await invite(original.id, "tauschoriginal@example.test");
    const browser = await login("tauschoriginal@example.test");
    const event = await office.add("/api/events", {
      title: "Diensttauschtermin",
      eventGroupId: eventGroup.id,
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    });
    await office.json("/api/events/" + event.id + "/demand", "PATCH", {
      serviceId: service.id,
      count: 1,
    });
    const position = await env.db.position.findFirstOrThrow({
      where: { eventId: event.id },
    });
    await office.add("/api/positions/" + position.id + "/request", {
      personId: original.id,
    });
    const nothing = {
      services: 0,
      bookings: 0,
      followUps: 0,
      notifications: 0,
    };
    // Without the right the answer goes through the mailed link.
    expect(await browser.json("/api/tasks")).toEqual({
      ...nothing,
      notifications: 1,
    });
    await grant(grants.id, "service.respond", "EVENT_GROUP", eventGroup.id);
    expect(await browser.json("/api/tasks")).toEqual({
      ...nothing,
      services: 1,
      notifications: 1,
    });
    await client().json("/api/service-link/answer", "POST", {
      token: tokenFrom(
        await mailText(
          env.mailUrl,
          "tauschoriginal@example.test",
          "Dienstanfrage: Tauschbegrüßung",
        ),
      ),
      answer: "ACCEPTED",
    });
    const path = "/api/positions/" + position.id + "/swaps";
    expect(
      (await browser.call(path, "POST", { personId: replacement.id })).status,
    ).toBe(403);
    await grant(grants.id, "service.swap", "EVENT_GROUP", eventGroup.id);
    expect(
      (await browser.call(path, "POST", { personId: outsider.id })).status,
    ).toBe(403);
    const swap = await browser.add<{ id: string; status: string }>(path, {
      personId: replacement.id,
    });
    expect(swap.status).toBe("OFFERED");
    // Neither the accepted service nor the own offer waits for an answer.
    expect(await browser.json("/api/tasks")).toEqual(nothing);
    expect(await office.json("/api/events/" + event.id)).toMatchObject({
      positions: [
        {
          state: "SWAP_PENDING",
          attempts: [{ person: { id: original.id }, state: "ACCEPTED" }],
        },
      ],
    });
    const token = tokenFrom(
      await mailText(
        env.mailUrl,
        "tauschersatz@example.test",
        "Diensttausch: Tauschbegrüßung",
      ),
    );
    const responsePath = "/api/service-swap-link/respond";
    const payload = { token, answer: "ACCEPTED" };
    expect(await client().json(responsePath, "POST", payload)).toMatchObject({
      status: "AWAITING_APPROVAL",
    });
    expect(await client().json(responsePath, "POST", payload)).toMatchObject({
      status: "AWAITING_APPROVAL",
    });
    const approval = "/api/service-swaps/" + swap.id + "/approve";
    expect(
      (await browser.call(approval, "POST", { approve: true })).status,
    ).toBe(403);
    expect(
      await office.json(approval, "POST", { approve: true }),
    ).toMatchObject({ status: "ACCEPTED" });
    expect(
      await office.json(approval, "POST", { approve: true }),
    ).toMatchObject({ status: "ACCEPTED" });
    expect(await office.json("/api/events/" + event.id)).toMatchObject({
      positions: [
        {
          state: "ACCEPTED",
          attempts: [
            { person: { id: original.id }, state: "ACCEPTED" },
            { person: { id: replacement.id }, state: "ACCEPTED" },
          ],
        },
      ],
    });
    for (const address of [
      "tauschoriginal@example.test",
      "tauschersatz@example.test",
    ]) {
      await mailText(
        env.mailUrl,
        address,
        "Diensttausch bestätigt: Tauschbegrüßung",
      );
      expect(
        await matchingMail(
          env.mailUrl,
          address,
          "Diensttausch bestätigt: Tauschbegrüßung",
        ),
      ).toHaveLength(1);
    }
  });
});
