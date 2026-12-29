import { requireFixture } from "../../../tests/fixture";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { PASSWORD } from "./environment";
import { mailText, matchingMail } from "./mailbox";
import { pdfFixture } from "./document-fixtures";
import { today, futureStart, futureEnd } from "./support/dates";
import { tokenFrom } from "./support/http-client";
import { apiTest } from "./support/api";

const { env, office, client, login, person, group, member, grant, invite } =
  apiTest();

describe("Rechte und Geltungsbereiche", () => {
  it("schützt neue REST-Aktionen ohne Recht und im fremden Geltungsbereich", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "REST eigener Standort",
    });
    const other = await office.add("/api/admin/directory/campuses", {
      name: "REST fremder Standort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "REST geschützte Gruppe",
      campusId: campus.id,
    });
    const otherGroup = await office.add("/api/event-groups", {
      name: "REST fremde Gruppe",
      campusId: other.id,
    });
    const venue = await office.add("/api/venues", {
      name: "REST Saal",
      campusId: campus.id,
      room: "Saal",
    });
    const team = await group("REST geschütztes Team", "TEAM", {
      campusId: campus.id,
    });
    const rights = await group("REST Rechte", "USER");
    const user = await person("RESTFremd");
    const affected = await person("RESTBetroffen", undefined, {
      campusId: campus.id,
    });
    await member(rights.id, user.id, requireFixture(rights.roles[0]).id);
    await invite(user.id, "restfremd@example.test");
    const subject = await login("restfremd@example.test");
    const schedule = {
      title: "REST Termin",
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    };
    const event = await office.add("/api/events", {
      ...schedule,
      eventGroupId: eventGroup.id,
    });
    const type = await office.add("/api/event-types", {
      name: "REST Typ",
      entriesEnabled: false,
      eventFields: [],
      entryFields: [],
    });
    const templateInput = {
      name: "REST Vorlage",
      eventTypeId: type.id,
      venueId: venue.id,
      durationMinutes: 60,
      services: [],
      resourceIds: [],
    };
    const tp = `/api/event-groups/${eventGroup.id}/templates`;
    const template = await office.add(tp, templateInput);
    const resourceInput = {
      name: "REST Bus",
      campusId: campus.id,
      mode: "APPROVAL",
      kind: "VEHICLE",
      approvalGroupId: team.id,
      venueId: null,
    };
    const resource = await office.add("/api/resources", resourceInput);
    const period = {
      resourceId: resource.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    };
    const booking = await office.add("/api/resources/bookings", {
      ...period,
      purpose: "Rechtetest",
    });
    const seriesInput = {
      title: "REST Serie",
      venueId: venue.id,
      eventGroupId: eventGroup.id,
      rule: {
        frequency: "weekly",
        interval: 1,
        weekdays: [7],
        count: 1,
        localTime: "10:00",
        durationMinutes: 60,
        startDate: today,
      },
    };
    const created = await office.add<{ id: string; eventIds: string[] }>(
      "/api/calendar/series",
      seriesInput,
    );
    const range = { from: today, through: today };
    const ap = `/api/people/${affected.id}/absences`;
    const absence = await office.add(ap, range);
    const feed = await office.add("/api/calendar/feeds", {
      eventGroupId: eventGroup.id,
    });
    const category = await office.add("/api/service-categories", {
      name: "REST Kategorie",
    });
    const service = await office.add("/api/services", {
      name: "REST Dienst",
      teamId: team.id,
      categoryId: category.id,
    });
    const position = await env.db.position.create({
      data: {
        eventId: event.id,
        serviceId: service.id,
        number: 1,
        state: "SWAP_PENDING",
      },
    });
    const attempt = await env.db.assignmentAttempt.create({
      data: {
        positionId: position.id,
        personId: affected.id,
        state: "ACCEPTED",
        digest: randomUUID(),
        expiresAt: futureStart,
        reminderAt: futureStart,
      },
    });
    const swap = await env.db.swapRequest.create({
      data: {
        positionId: position.id,
        sourceAttemptId: attempt.id,
        offeredById: affected.id,
        needsApproval: true,
        expiresAt: futureStart,
      },
    });
    const song = await env.db.song.create({
      data: {
        title: "REST Lied",
        fileName: "REST Lied.sng",
        digest: randomUUID(),
        author: "",
        melody: "",
        lyrics: "",
        content: new Uint8Array(),
      },
    });
    const arInput = {
      name: "REST Arrangement",
      defaultKey: "C",
      songBeamerVariant: null,
    };
    const arrangement = await env.db.songArrangement.create({
      data: { ...arInput, songId: song.id },
    });
    const sp = `/api/songs/${song.id}/arrangements`;
    const asset = `${sp}/${arrangement.id}`;
    const score = new FormData();
    score.set(
      "file",
      new Blob([new Uint8Array(pdfFixture("REST Noten"))]),
      "Noten.pdf",
    );
    const ep = `/api/events/${event.id}`;
    const blocked: readonly [string, string, unknown?][] = [
      ["POST", "/api/calendar/series", seriesInput],
      [
        "PATCH",
        `/api/calendar/series/occurrences/${created.eventIds[0]}`,
        { scope: "single", schedule, expectedRevision: 0 },
      ],
      ["GET", tp],
      ["GET", `${tp}/options`],
      ["POST", tp, templateInput],
      ["PATCH", `${tp}/${template.id}`, templateInput],
      ["PATCH", `${tp}/${template.id}/archive`],
      ["GET", ap],
      ["POST", ap, range],
      ["PATCH", `${ap}/${absence.id}`, range],
      ["DELETE", `${ap}/${absence.id}`],
      [
        "PUT",
        `/api/my-services/preferences/${service.id}`,
        { preference: "PREFERRED", monthlyLimit: 1 },
      ],
      ["GET", `/api/positions/${position.id}/swap-candidates`],
      ["POST", `/api/positions/${position.id}/swaps`, { personId: null }],
      ["GET", `${ep}/swaps`],
      ["POST", `/api/service-swaps/${swap.id}/respond`, { answer: "ACCEPTED" }],
      ["POST", `/api/service-swaps/${swap.id}/approve`, { approve: true }],
      ["POST", "/api/resources", resourceInput],
      ["PATCH", `/api/resources/${resource.id}`, resourceInput],
      ["PATCH", `/api/resources/${resource.id}/archive`],
      ["POST", "/api/resources/availability", period],
      ["POST", "/api/resources/bookings", period],
      [
        "PATCH",
        `/api/resources/bookings/${booking.id}`,
        { status: "CONFIRMED" },
      ],
      [
        "PATCH",
        `/api/resources/bookings/${booking.id}/note`,
        { purpose: "Umzug", contactId: null },
      ],
      ["POST", `${ep}/preview-change`, { schedule }],
      ["PATCH", `${ep}/change`, { schedule, expectedRevision: 0 }],
      ["GET", sp],
      ["POST", sp, arInput],
      ["PATCH", asset, arInput],
      ["PATCH", `${asset}/archive`],
      ["GET", `${asset}/score`],
      ["PUT", `${asset}/score`, score],
      ["GET", `${ep}/agenda/songs/${song.id}/arrangements`],
      ["GET", `${ep}/agenda/arrangements/${arrangement.id}/score`],
      ["GET", `${ep}/agenda/songbeamer.col`],
      ["POST", "/api/calendar/feeds", { eventGroupId: eventGroup.id }],
      ["GET", `${ep}/calendar.ics`],
    ];
    async function check() {
      for (const [method, path, body] of blocked)
        expect(
          (await subject.call(path, method, body)).status,
          method + " " + path,
        ).toBe(403);
      for (const path of [
        "/api/resources?campusId=" + campus.id,
        "/api/resources/bookings?" + new URLSearchParams(period).toString(),
        "/api/my-services/swaps",
        "/api/my-services/preferences",
        "/api/calendar/feeds",
      ])
        expect(await subject.json(path)).toEqual([]);
      const options = await subject.json<{ campuses: { id: string }[] }>(
        "/api/resources/options",
      );
      expect(options.campuses).not.toContainEqual(
        expect.objectContaining({ id: campus.id }),
      );
      expect(
        (await subject.call(`/api/calendar/feeds/${feed.id}`, "DELETE")).status,
      ).toBe(404);
    }
    await check();
    for (const right of [
      "calendar.read",
      "calendar.edit",
      "event.edit",
      "song.read",
      "song.assign",
      "agenda.read",
      "service.assign",
      "service.swap",
    ])
      await grant(rights.id, right, "EVENT_GROUP", otherGroup.id);
    for (const right of [
      "eventGroup.manage",
      "resource.read",
      "resource.manage",
      "resource.book",
      "resource.approve",
      "absence.edit",
    ])
      await grant(rights.id, right, "CAMPUS", other.id);
    await check();
    const bogus = "a".repeat(43);
    expect(
      (await client().call("/api/calendar/feeds/" + bogus + ".ics")).status,
    ).toBe(404);
    expect(
      (
        await client().call("/api/service-swap-link/preview", "POST", {
          token: bogus,
        })
      ).status,
    ).toBe(410);
    expect(
      (
        await client().call("/api/service-swap-link/respond", "POST", {
          token: bogus,
          answer: "ACCEPTED",
        })
      ).status,
    ).toBe(410);
  });

  it("schützt Benutzergruppen-Identitäten vor delegierter Personenverwaltung", async () => {
    const operator = await person("Buerodelegation");
    const role = await group("Delegierter Personenservice", "USER");
    await member(role.id, operator.id, requireFixture(role.roles[0]).id);
    await grant(role.id, "person.read", "GLOBAL", undefined, 3);
    await grant(role.id, "person.edit", "GLOBAL", undefined, 3);
    await grant(role.id, "person.invite");
    await grant(role.id, "person.archive");
    await grant(role.id, "audit.read");
    await invite(operator.id, "buerodelegation@example.test");
    const delegated = await login("buerodelegation@example.test");
    expect((await delegated.call("/api/admin/audit")).status).toBe(403);

    const subject = await person("Rechtekonto");
    const profile = "/api/people/" + subject.id;
    await delegated.add(profile + "/invitation", {});
    const originalLink = tokenFrom(
      await mailText(
        env.mailUrl,
        "rechtekonto@example.test",
        "Einladung zur Gemeindeplanung",
      ),
    );
    await delegated.json(profile, "PATCH", {
      email: "rechtekonto-neu@example.test",
    });
    await delegated.json(profile, "PATCH", {
      email: "rechtekonto@example.test",
    });
    expect(await delegated.json(profile + "/invitation")).toMatchObject({
      state: "EXPIRED",
    });
    expect(
      (
        await client().call("/api/auth/accept-invitation", "POST", {
          token: originalLink,
          password: PASSWORD,
        })
      ).status,
    ).toBe(400);

    await delegated.add(profile + "/invitation", {});
    await expect
      .poll(
        async () =>
          (
            await matchingMail(
              env.mailUrl,
              "rechtekonto@example.test",
              "Einladung zur Gemeindeplanung",
            )
          ).length,
      )
      .toBe(2);
    const pending = tokenFrom(
      await mailText(
        env.mailUrl,
        "rechtekonto@example.test",
        "Einladung zur Gemeindeplanung",
      ),
    );
    const managedRole = await group("Besondere Zuständigkeit", "USER");
    await member(
      managedRole.id,
      subject.id,
      requireFixture(managedRole.roles[0]).id,
    );
    expect(
      (
        await client().call("/api/auth/accept-invitation", "POST", {
          token: pending,
          password: PASSWORD,
        })
      ).status,
    ).toBe(400);
    expect(await delegated.json(profile)).toMatchObject({
      canInvite: false,
      canArchive: false,
    });
    expect(
      (
        await delegated.call(profile, "PATCH", {
          email: "andere-adresse@example.test",
        })
      ).status,
    ).toBe(403);
    expect(
      (await delegated.call(profile + "/archive", "PATCH", { archived: true }))
        .status,
    ).toBe(403);
    expect(
      (await delegated.call(profile + "/invitation", "POST", {})).status,
    ).toBe(403);
    await office.add(profile + "/invitation", {});
    await expect
      .poll(
        async () =>
          (
            await matchingMail(
              env.mailUrl,
              "rechtekonto@example.test",
              "Einladung zur Gemeindeplanung",
            )
          ).length,
      )
      .toBe(3);
    const managed = tokenFrom(
      await mailText(
        env.mailUrl,
        "rechtekonto@example.test",
        "Einladung zur Gemeindeplanung",
      ),
    );
    await member(
      managedRole.id,
      subject.id,
      requireFixture(managedRole.roles[0]).id,
    );
    await client().add("/api/auth/accept-invitation", {
      token: managed,
      password: PASSWORD,
    });
    const memberSession = await login("rechtekonto@example.test");
    expect(
      await office.json(profile + "/archive", "PATCH", { archived: true }),
    ).toEqual({ archived: true });
    expect((await memberSession.call("/api/auth/me")).status).toBe(401);
    expect(
      await office.json(profile + "/archive", "PATCH", { archived: false }),
    ).toEqual({ archived: false });
    expect((await memberSession.call("/api/auth/me")).status).toBe(401);
    const newSession = await login("rechtekonto@example.test");
    expect((await newSession.call("/api/auth/me")).status).toBe(200);
  });

  it("schützt die letzte Rechteverwaltung und verlangt verifizierte Konten für neue Benutzergruppen", async () => {
    const adminGrant = await env.db.grant.findFirstOrThrow({
      where: { permission: "access.manage", scope: "GLOBAL", archivedAt: null },
    });
    expect(
      (
        await office.call(
          "/api/access/grants/" + adminGrant.id + "/archive",
          "PATCH",
        )
      ).status,
    ).toBe(409);

    const team = await group("Befristete Mitgliedschaft", "TEAM");
    const helper = await person("BefristeterHelfer");
    await member(
      team.id,
      helper.id,
      requireFixture(team.roles[0]).id,
      "2024-01-01",
    );
    await office.add("/api/groups/" + team.id + "/members", {
      personId: helper.id,
      roleId: requireFixture(team.roles[0]).id,
      state: "PENDING",
      validFrom: "2024-02-01",
      validTo: "2024-03-01",
    });
    expect(
      await office.json("/api/groups/" + team.id + "/members?at=2024-04-01"),
    ).toMatchObject([
      { personId: helper.id, state: "ACTIVE", validFrom: "2024-03-01" },
    ]);

    await env.db.userAccount.create({
      data: {
        personId: helper.id,
        email: "befristeterhelfer@example.test",
        passwordHash: "fixture",
        verifiedForAccess: false,
      },
    });
    const role = await group("Verifizierte Benutzergruppe", "USER");
    const members = "/api/groups/" + role.id + "/members";
    const membership = {
      personId: helper.id,
      roleId: requireFixture(role.roles[0]).id,
      state: "ACTIVE",
      validFrom: today,
    };
    expect((await office.call(members, "POST", membership)).status).toBe(409);
    await invite(helper.id, "befristeterhelfer@example.test");
    await office.add(members, membership);
  });

  it("begrenzt die Simulation auf eigene Rechte und widerruft Abos beim Passwort-Reset", async () => {
    const simulator = await person("Simulantin");
    const plain = await person("Ohnerechte");
    const simulators = await group("Simulation delegiert", "USER");
    await member(
      simulators.id,
      simulator.id,
      requireFixture(simulators.roles[0]).id,
    );
    await grant(simulators.id, "access.simulate");
    await invite(simulator.id, "simulantin@example.test");
    const browser = await login("simulantin@example.test");
    const admin = await office.json<{ personId: string }>("/api/auth/me");

    const elevated = await browser.call("/api/auth/me", "GET", undefined, {
      "x-simulate-person": admin.personId,
    });
    expect(elevated.status).toBe(403);
    const lower = await browser.call("/api/auth/me", "GET", undefined, {
      "x-simulate-person": plain.id,
    });
    expect(lower.status).toBe(200);
    expect(await lower.json()).toMatchObject({ simulation: true });

    const feed = await browser.add<{ id: string; url: string }>(
      "/api/calendar/feeds",
      {
        eventGroupId: null,
      },
    );
    const path = new URL(feed.url).pathname;
    expect((await client().call(path)).status).toBe(200);
    await client().add("/api/auth/reset-request", {
      email: "simulantin@example.test",
    });
    await client().add("/api/auth/reset", {
      token: tokenFrom(
        await mailText(
          env.mailUrl,
          "simulantin@example.test",
          "Passwort zurücksetzen",
        ),
      ),
      password: "Neues-Simulationspasswort-1",
    });
    expect((await client().call(path)).status).toBe(404);
  });
});
