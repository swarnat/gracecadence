import { requireFixture } from "../../../tests/fixture";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { mailText, matchingMail } from "./mailbox";
import { digest } from "../src/primitives";
import { today, futureStart, futureEnd } from "./support/dates";
import { tokenFrom } from "./support/http-client";
import { apiTest } from "./support/api";

const { env, office, client, person, group, member, grant } = apiTest();

describe("Dienstanfragen und Erinnerungen", () => {
  it("erinnert genau einmal, benachrichtigt je Person und übernimmt Einsätze bei einer Dublette", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Planungsstandort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Integration Events",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Saal Test",
      campusId: campus.id,
      room: "1",
    });
    const secondVenue = await office.add("/api/venues", {
      name: "Gemeindehaus Test",
      campusId: campus.id,
      address: "Weg 1",
    });
    const teamName = "Integration Welcome";
    const team = await group(teamName, "TEAM", {
      campusId: campus.id,
    });
    const category = await office.add("/api/service-categories", {
      name: "Welcome Test",
    });
    const service = await office.add("/api/services", {
      name: "Türdienst",
      teamId: team.id,
      categoryId: category.id,
    });
    expect(
      (
        await office.call("/api/service-categories/" + category.id, "PATCH", {
          archived: true,
        })
      ).status,
    ).toBe(409);
    const helper = await person("Helferin");
    await member(team.id, helper.id, requireFixture(team.roles[0]).id);
    const schedule = {
      title: "Integration Sonntag",
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    };
    const event = await office.add("/api/events", {
      ...schedule,
      eventGroupId: eventGroup.id,
    });
    await office.json("/api/events/" + event.id + "/demand", "PATCH", {
      serviceId: service.id,
      count: 2,
    });
    await office.json("/api/admin/settings", "PATCH", {
      name: "Gemeinde Integration",
      reminderHours: 12,
      answerRetentionDays: 30,
      imprintUrl: null,
      privacyUrl: null,
    });
    expect(await office.json("/api/directory")).toMatchObject({
      settings: { reminderHours: 12, name: "Gemeinde Integration" },
    });
    const detail = await office.json<{
      positions: { id: string; state: string }[];
    }>("/api/events/" + event.id);
    expect(detail.positions.map((position) => position.state)).toEqual([
      "OPEN",
      "OPEN",
    ]);
    const first = requireFixture(detail.positions[0]).id;
    const sameService = requireFixture(detail.positions[1]).id;
    const race = await Promise.all(
      [1, 2].map(() =>
        office.call("/api/positions/" + first + "/request", "POST", {
          personId: helper.id,
        }),
      ),
    );
    expect(race.map((response) => response.status).sort()).toEqual([201, 409]);
    const link = tokenFrom(
      await mailText(
        env.mailUrl,
        "helferin@example.test",
        "Dienstanfrage: Türdienst",
      ),
    );
    const attempt = await env.db.assignmentAttempt.findFirstOrThrow({
      where: { positionId: first },
    });
    expect(
      Math.abs(+attempt.reminderAt - +attempt.requestedAt - 12 * 3600000),
    ).toBeLessThan(500);
    await env.db.assignmentAttempt.update({
      where: { id: attempt.id },
      data: { reminderAt: new Date(0) },
    });
    await env.db
      .$executeRaw`UPDATE pgboss.job SET start_after = now() WHERE name = 'gemeinde-service-reminder' AND data->>'id' = ${attempt.id} AND data->>'task' = 'remind'`;
    const reminder = await mailText(
      env.mailUrl,
      "helferin@example.test",
      "Erinnerung: Türdienst",
    );
    expect(tokenFrom(reminder)).toBe(link);
    await env.db
      .$executeRaw`UPDATE pgboss.job SET state = 'retry', start_after = now() WHERE name = 'gemeinde-service-reminder' AND data->>'id' = ${attempt.id} AND data->>'task' = 'remind'`;
    // The repeated job must finish, and every mail it queued must be
    // delivered, before the mailbox can prove that no second reminder exists.
    await expect
      .poll(
        async () =>
          (
            await env.db.$queryRaw<{ state: string }[]>`
              SELECT state FROM pgboss.job
              WHERE name = 'gemeinde-service-reminder' AND data->>'id' = ${attempt.id} AND data->>'task' = 'remind'`
          ).map(({ state }) => state),
        { timeout: 15000 },
      )
      .toEqual(["completed"]);
    await expect
      .poll(() =>
        env.db.outboundMail.count({
          where: {
            attemptId: attempt.id,
            sentAt: null,
            canceledAt: null,
            failedAt: null,
          },
        }),
      )
      .toBe(0);
    expect(
      await matchingMail(
        env.mailUrl,
        "helferin@example.test",
        "Erinnerung: Türdienst",
      ),
    ).toHaveLength(1);
    const answers = await Promise.all(
      [1, 2].map(() =>
        client().call("/api/service-link/answer", "POST", {
          token: link,
          answer: "ACCEPTED",
        }),
      ),
    );
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 410]);
    expect(
      (
        await client().call("/api/service-link/answer", "POST", {
          token: link,
          answer: "DECLINED",
        })
      ).status,
    ).toBe(410);
    expect(
      (
        await office.call(
          "/api/positions/" + sameService + "/request",
          "POST",
          { personId: helper.id },
        )
      ).status,
    ).toBe(404);
    const demand = "/api/events/" + event.id + "/demand";
    expect(
      (await office.call(demand, "PATCH", { serviceId: service.id, count: 0 }))
        .status,
    ).toBe(409);
    await office.json(demand, "PATCH", { serviceId: service.id, count: 1 });
    expect(
      await env.db.position.findUnique({ where: { id: sameService } }),
    ).toMatchObject({
      archivedAt: expect.any(Date) as unknown,
    });
    await office.json(demand, "PATCH", { serviceId: service.id, count: 2 });
    expect(
      await env.db.position.findUnique({ where: { id: sameService } }),
    ).toMatchObject({
      archivedAt: null,
      state: "OPEN",
    });
    const extraService = await office.add("/api/services", {
      name: "Gästebetreuung",
      teamId: team.id,
      categoryId: category.id,
    });
    await office.json("/api/events/" + event.id + "/demand", "PATCH", {
      serviceId: extraService.id,
      count: 1,
    });
    const second = (
      await env.db.position.findFirstOrThrow({
        where: { eventId: event.id, serviceId: extraService.id },
      })
    ).id;
    expect(
      await office.json("/api/positions/" + second + "/candidates"),
    ).toContainEqual(
      expect.objectContaining({ id: helper.id, hasOverlap: true }),
    );
    await office.add("/api/positions/" + second + "/request", {
      personId: helper.id,
    });
    const pendingBeforeMove = await env.db.assignmentAttempt.findFirstOrThrow({
      where: { positionId: second, state: "REQUESTED" },
    });
    expect(pendingBeforeMove.expiresAt.toISOString()).toBe(futureStart);
    await env.db.assignmentAttempt.update({
      where: { id: pendingBeforeMove.id },
      data: { reminderAt: pendingBeforeMove.expiresAt },
    });
    const moved = {
      ...schedule,
      startsAt: new Date(+new Date(futureStart) + 3600000).toISOString(),
      endsAt: new Date(+new Date(futureEnd) + 3600000).toISOString(),
      venueId: secondVenue.id,
    };
    await office.json("/api/events/" + event.id, "PATCH", moved);
    await office.json("/api/events/" + event.id, "PATCH", moved);
    expect(
      await env.db.assignmentAttempt.findUnique({
        where: { id: pendingBeforeMove.id },
      }),
    ).toMatchObject({
      state: "REQUESTED",
      expiresAt: new Date(moved.startsAt),
    });
    const scheduledJobs = await env.db.$queryRaw<{ task: string }[]>`
      SELECT data->>'task' AS task FROM pgboss.job
      WHERE name = 'gemeinde-service-reminder'
        AND data->>'id' = ${pendingBeforeMove.id}
        AND (
          (data->>'task' = 'expire' AND start_after = ${new Date(moved.startsAt)})
          OR (data->>'task' = 'remind' AND start_after = ${pendingBeforeMove.expiresAt})
        )
      ORDER BY task
    `;
    expect(scheduledJobs).toEqual([{ task: "expire" }, { task: "remind" }]);
    const mail = await mailText(
      env.mailUrl,
      "helferin@example.test",
      "Termin geändert: Integration Sonntag",
    );
    expect(mail).toContain("Gemeindehaus Test");
    expect(
      await matchingMail(
        env.mailUrl,
        "helferin@example.test",
        "Termin geändert: Integration Sonntag",
      ),
    ).toHaveLength(1);

    const volunteer = await person("Kontaktwechsel");
    await member(team.id, volunteer.id, requireFixture(team.roles[0]).id);
    await office.add("/api/positions/" + sameService + "/request", {
      personId: volunteer.id,
    });
    const sourceRequest = await env.db.assignmentAttempt.findFirstOrThrow({
      where: { positionId: second, personId: helper.id },
    });
    expect(
      (
        await office.call("/api/people/" + volunteer.id + "/merge", "POST", {
          sourceId: helper.id,
          takeFromSource: [],
        })
      ).status,
    ).toBe(409);
    expect(
      await env.db.assignmentAttempt.findUnique({
        where: { id: sourceRequest.id },
      }),
    ).toMatchObject({
      state: "REQUESTED",
      personId: helper.id,
    });
    expect(
      await env.db.person.findUnique({ where: { id: helper.id } }),
    ).toMatchObject({ archivedAt: null });
    const outdatedResponse = tokenFrom(
      await mailText(
        env.mailUrl,
        "kontaktwechsel@example.test",
        "Dienstanfrage: Türdienst",
      ),
    );
    await office.json("/api/people/" + volunteer.id, "PATCH", {
      email: "kontaktwechsel-neu@example.test",
    });
    expect(
      (
        await client().call("/api/service-link/preview", "POST", {
          token: outdatedResponse,
        })
      ).status,
    ).toBe(410);
    expect(
      await env.db.position.findUnique({ where: { id: sameService } }),
    ).toMatchObject({ state: "OPEN" });

    const agendaRoute = "/api/events/" + event.id + "/agenda";
    const agendaPoint = {
      id: randomUUID(),
      title: "Begrüßung",
      duration: 5,
      notes: "",
      song: null,
      tasks: [
        { title: "Aushang", personId: helper.id },
        { title: "Empfang", personId: helper.id },
        { title: "Raum vorbereiten", personId: volunteer.id },
        { title: "Material verteilen", personId: null },
      ],
    };
    await office.json(agendaRoute, "PATCH", {
      revision: 0,
      items: [agendaPoint],
    });
    const kept = await person("Behalten");
    const historyRoute = "/api/groups/" + team.id + "/members";
    const sourcePeriod = await office.add(historyRoute, {
      personId: helper.id,
      roleId: requireFixture(team.roles[0]).id,
      state: "ACTIVE",
      validFrom: "2020-01-01",
      validTo: "2020-04-01",
    });
    const keptPeriod = await office.add(historyRoute, {
      personId: kept.id,
      roleId: requireFixture(team.roles[0]).id,
      state: "LEFT",
      validFrom: "2020-02-01",
      validTo: "2020-03-01",
    });
    await office.add("/api/people/" + kept.id + "/merge", {
      sourceId: helper.id,
      takeFromSource: ["email"],
    });
    expect(await office.json(agendaRoute)).toMatchObject({
      revision: 2,
      items: [
        {
          ...agendaPoint,
          tasks: [
            { title: "Aushang", personId: kept.id },
            { title: "Empfang", personId: kept.id },
            { title: "Raum vorbereiten", personId: volunteer.id },
            { title: "Material verteilen", personId: null },
          ],
        },
      ],
    });
    expect(
      (await office.call(agendaRoute, "PATCH", { revision: 1, items: [] }))
        .status,
    ).toBe(409);
    const activity = "/api/people/" + kept.id + "/activity";
    expect(await office.json(activity)).toMatchObject({
      memberships: expect.arrayContaining([
        expect.objectContaining({
          groupName: teamName,
          state: "ACTIVE",
          validFrom: today,
          validTo: null,
        }),
      ]) as unknown,
      assignments: expect.arrayContaining([
        expect.objectContaining({
          eventId: event.id,
          state: "ACCEPTED",
          serviceName: "Türdienst",
        }),
        expect.objectContaining({ eventId: event.id, state: "REQUESTED" }),
      ]) as unknown,
    });
    expect(await office.json("/api/people/" + helper.id + "/activity")).toEqual(
      {
        memberships: [],
        assignments: [],
      },
    );
    const viewer = await person("Aktivitaetsansicht");
    const viewerScope = await group("Aktivitätsleser", "USER");
    await member(
      viewerScope.id,
      viewer.id,
      requireFixture(viewerScope.roles[0]).id,
    );
    const simulate = { "x-simulate-person": viewer.id };
    expect(
      (await office.call(activity, "GET", undefined, simulate)).status,
    ).toBe(403);
    await grant(viewerScope.id, "person.read");
    const withoutScopes = await office.call(
      activity,
      "GET",
      undefined,
      simulate,
    );
    expect(withoutScopes.status).toBe(200);
    expect(await withoutScopes.json()).toEqual({
      memberships: [],
      assignments: [],
    });
    await grant(viewerScope.id, "service.read", "EVENT_GROUP", eventGroup.id);
    const withServiceScope = await office.call(
      activity,
      "GET",
      undefined,
      simulate,
    );
    expect(withServiceScope.status).toBe(200);
    expect(await withServiceScope.json()).toMatchObject({
      memberships: [],
      assignments: [{ eventId: event.id }, { eventId: event.id }],
    });
    const membershipHistory = await env.db.membership.findMany({
      where: { personId: kept.id, groupId: team.id, archivedAt: null },
      orderBy: { validFrom: "asc" },
    });
    expect(
      membershipHistory.map(({ validFrom, validTo, state }) => [
        validFrom.toISOString().slice(0, 10),
        validTo?.toISOString().slice(0, 10) ?? null,
        state,
      ]),
    ).toEqual([
      ["2020-01-01", "2020-04-01", "ACTIVE"],
      [today, null, "ACTIVE"],
    ]);
    expect(requireFixture(membershipHistory[0]).id).toBe(sourcePeriod.id);
    expect(
      await env.db.membership.findUnique({ where: { id: keptPeriod.id } }),
    ).toMatchObject({
      archivedAt: expect.any(Date) as unknown,
    });
    expect(
      await env.db.assignmentAttempt.count({
        where: { personId: kept.id, positionId: { in: [first, second] } },
      }),
    ).toBe(2);
    expect(
      await env.db.person.findUnique({ where: { id: helper.id } }),
    ).toMatchObject({
      mergedIntoId: kept.id,
      archivedAt: expect.any(Date) as unknown,
    });

    const externalCampus = await office.add("/api/admin/directory/campuses", {
      name: "Entfernter Standort",
    });
    const externalTeam = await group("Entferntes Team", "TEAM", {
      campusId: externalCampus.id,
    });
    const externalPerson = await person("Standortfremd");
    await member(
      externalTeam.id,
      externalPerson.id,
      requireFixture(externalTeam.roles[0]).id,
    );
    const changeService = {
      name: "Türdienst",
      teamId: externalTeam.id,
      categoryId: category.id,
    };
    await office.json("/api/services/" + service.id, "PATCH", changeService);
    expect(
      await office.json("/api/positions/" + sameService + "/candidates"),
    ).toEqual([]);
    expect(
      (
        await office.call(
          "/api/positions/" + sameService + "/request",
          "POST",
          { personId: externalPerson.id },
        )
      ).status,
    ).toBe(404);
    await office.json("/api/services/" + service.id, "PATCH", {
      ...changeService,
      teamId: team.id,
    });

    await office.add("/api/positions/" + sameService + "/request", {
      personId: volunteer.id,
    });
    const delayedToken = tokenFrom(
      await mailText(
        env.mailUrl,
        "kontaktwechsel-neu@example.test",
        "Dienstanfrage: Türdienst",
      ),
    );
    await env.db.assignmentAttempt.update({
      where: { digest: digest(delayedToken) },
      data: { expiresAt: new Date(0) },
    });
    const latest = {
      ...moved,
      startsAt: new Date(+new Date(moved.startsAt) + 3600000).toISOString(),
      endsAt: new Date(+new Date(moved.endsAt) + 3600000).toISOString(),
    };
    await office.json("/api/events/" + event.id, "PATCH", latest);
    expect(
      (
        await client().call("/api/service-link/preview", "POST", {
          token: delayedToken,
        })
      ).status,
    ).toBe(410);
    expect(
      await env.db.position.findUnique({ where: { id: sameService } }),
    ).toMatchObject({ state: "OPEN" });
    // The expired service request is no longer active, but the person still
    // owns the agenda task "Raum vorbereiten" and must receive one notice.
    await mailText(
      env.mailUrl,
      "kontaktwechsel-neu@example.test",
      "Termin geändert: Integration Sonntag",
    );
    await expect
      .poll(
        async () =>
          (
            await env.db.outboundMail.findUnique({
              where: { key: "schedule:" + event.id + ":2:" + volunteer.id },
            })
          )?.sentAt,
      )
      .toBeInstanceOf(Date);
    expect(
      await matchingMail(
        env.mailUrl,
        "kontaktwechsel-neu@example.test",
        "Termin geändert: Integration Sonntag",
      ),
    ).toHaveLength(1);
    const scheduleMail = (version: number) =>
      env.db.outboundMail.findUnique({
        where: { key: "schedule:" + event.id + ":" + version + ":" + kept.id },
      });
    await expect
      .poll(async () => (await scheduleMail(2))?.sentAt)
      .toBeInstanceOf(Date);
    const rejectedBefore = await env.smtp.refused();
    await env.smtp.block(true);
    try {
      await office.json("/api/events/" + event.id, "PATCH", {
        ...moved,
        title: "Zwischenstand",
      });
      await expect
        .poll(() => env.smtp.refused())
        .toBeGreaterThan(rejectedBefore);
      await office.json("/api/events/" + event.id, "PATCH", {
        ...latest,
        title: "Endstand",
      });
    } finally {
      await env.smtp.block(false);
    }
    await expect
      .poll(async () => (await scheduleMail(3))?.canceledAt, { timeout: 18000 })
      .toBeInstanceOf(Date);
    await expect
      .poll(async () => (await scheduleMail(4))?.sentAt, { timeout: 18000 })
      .toBeInstanceOf(Date);
    expect(
      await matchingMail(
        env.mailUrl,
        "helferin@example.test",
        "Termin geändert: Zwischenstand",
      ),
    ).toHaveLength(0);
    const withdrawal = await office.call(
      "/api/positions/" + first + "/withdraw",
      "POST",
    );
    expect(withdrawal.status).toBe(201);
    expect(
      await env.db.position.findUnique({ where: { id: first } }),
    ).toMatchObject({ state: "OPEN" });

    const remaining = await env.db.assignmentAttempt.findFirst({
      where: {
        position: { eventId: event.id },
        state: { in: ["REQUESTED", "ACCEPTED"] },
      },
    });
    if (!remaining)
      await office.add("/api/positions/" + first + "/request", {
        personId: kept.id,
      });
    await office.json("/api/events/" + event.id + "/archive", "PATCH", {});
    expect(
      await env.db.assignmentAttempt.count({
        where: {
          position: { eventId: event.id },
          state: { in: ["REQUESTED", "ACCEPTED"] },
        },
      }),
    ).toBe(0);
  });

  // Run the mail-producing stress case after tests that wait for individual messages.
});
