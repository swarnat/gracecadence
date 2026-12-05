import { requireFixture } from "../../../tests/fixture";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { ADMIN, PASSWORD, startEnvironment } from "./environment";
import { linkFrom, mailText } from "./mailbox";
import { Database } from "../src/database";
import { digest } from "../src/primitives";
import { createServicePlanningQueries } from "../src/infrastructure/service-planning/queries";
import type { Actor } from "../src/access";

let env: Awaited<ReturnType<typeof startEnvironment>>;
let cookie = "";
async function call(
  path: string,
  method = "GET",
  body?: unknown,
  authenticated = true,
) {
  return fetch(env.url + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(authenticated ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function json<T = { id: string }>(
  path: string,
  method = "GET",
  body?: unknown,
) {
  const response = await call(path, method, body);
  const value: unknown = await response.json();
  if (!response.ok)
    throw new Error(
      `${path}: ${response.status} ${JSON.stringify(value)}\n${env.logs()}`,
    );
  return value as T;
}
const add = (path: string, body: unknown) => json(path, "POST", body);
function tokenFrom(text: string) {
  return requireFixture(
    new URLSearchParams(new URL(linkFrom(text)).hash.slice(1)).get("token"),
  );
}
beforeAll(async () => {
  env = await startEnvironment();
  const login = await call(
    "/api/auth/login",
    "POST",
    { email: ADMIN, password: PASSWORD },
    false,
  );
  expect(login.ok).toBe(true);
  const [session] = requireFixture(login.headers.get("set-cookie")).split(
    ";",
    1,
  );
  assert(session);
  cookie = session;
});
afterAll(async () => {
  if (typeof env !== "undefined") await env.stop();
});

async function fixture() {
  const suffix = randomUUID();
  const campus = await add("/api/admin/directory/campuses", { name: suffix });
  const a = await add("/api/event-groups", {
    name: "A" + suffix,
    campusId: campus.id,
  });
  const b = await add("/api/event-groups", {
    name: "B" + suffix,
    campusId: campus.id,
  });
  const venue = await add("/api/venues", {
    name: suffix,
    room: "Saal",
    campusId: campus.id,
  });
  const types =
    await json<{ id: string; purpose: string; roles: { id: string }[] }[]>(
      "/api/group-types",
    );
  const type = requireFixture(types.find((t) => t.purpose === "TEAM"));
  const team = await add("/api/groups", {
    name: suffix,
    typeId: type.id,
    state: "ACTIVE",
    campusId: campus.id,
  });
  const category = await add("/api/service-categories", { name: suffix });
  const service = await add("/api/services", {
    name: suffix,
    teamId: team.id,
    categoryId: category.id,
  });
  const people = [];
  for (const firstName of ["Original", "Replacement", "Other"]) {
    const email = firstName.toLowerCase() + suffix + "@example.test";
    const person = await add("/api/people", {
      firstName,
      lastName: suffix,
      email,
    });
    await add(`/api/groups/${team.id}/members`, {
      personId: person.id,
      roleId: requireFixture(type.roles[1]).id,
      validFrom: "2020-01-01",
      state: "ACTIVE",
    });
    people.push({ ...person, email });
  }
  async function event(groupId: string, start: Date) {
    const schedule = {
      title: suffix,
      venueId: venue.id,
      startsAt: start.toISOString(),
      endsAt: new Date(+start + 3600000).toISOString(),
    };
    const event = await add("/api/events", {
      ...schedule,
      eventGroupId: groupId,
    });
    await json(`/api/events/${event.id}/demand`, "PATCH", {
      serviceId: service.id,
      count: 1,
    });
    const position = await env.db.position.findFirstOrThrow({
      where: { eventId: event.id },
    });
    return { ...event, position, schedule };
  }
  return { a, b, service, people, event };
}

it("excludes hidden event-group commitments from both workload indicators", async () => {
  const f = await fixture();
  const person = requireFixture(f.people[0]);
  const now = new Date();
  const target = await f.event(f.a.id, new Date(+now + 3600000));
  const visible = await f.event(f.a.id, new Date(+now - 3600000));
  const hidden = await f.event(f.b.id, new Date(+now - 3600000));
  await env.db.servicePreference.create({
    data: {
      personId: person.id,
      serviceId: f.service.id,
      preference: "PREFERRED",
      monthlyLimit: 2,
    },
  });
  async function accept(positionId: string) {
    await env.db.assignmentAttempt.create({
      data: {
        positionId,
        personId: person.id,
        state: "ACCEPTED",
        digest: randomUUID(),
        expiresAt: now,
        reminderAt: now,
      },
    });
    await env.db.position.update({
      where: { id: positionId },
      data: { state: "ACCEPTED" },
    });
  }
  await accept(visible.position.id);
  const actor: Actor = {
    accountId: randomUUID(),
    sessionId: randomUUID(),
    personId: person.id,
    name: "Planner A",
    simulation: false,
    totpEnabled: false,
    rights: [
      {
        permission: "service.assign",
        level: 5,
        scope: { kind: "EVENT_GROUP", id: f.a.id },
        grantId: randomUUID(),
        groupId: randomUUID(),
        groupName: "Planners",
        roleId: randomUUID(),
        roleName: "Planner",
        bundleName: null,
      },
    ],
  };
  vi.stubEnv("DATABASE_URL", env.databaseUrl);
  const db = new Database();
  try {
    const queries = createServicePlanningQueries(db);
    const before = requireFixture(
      (await queries.candidates(actor, target.position.id)).find(
        (p) => p.id === person.id,
      ),
    );
    expect(before).toMatchObject({
      acceptedLastEightWeeks: 1,
      aboveMonthlyLimit: false,
    });
    await accept(hidden.position.id);
    const after = requireFixture(
      (await queries.candidates(actor, target.position.id)).find(
        (p) => p.id === person.id,
      ),
    );
    expect(after).toEqual(before);
  } finally {
    await db.onApplicationShutdown();
    vi.unstubAllEnvs();
  }
});

it.each(["OFFERED", "AWAITING_APPROVAL"] as const)(
  "reconfirms a moved SWAP_PENDING commitment and cancels %s swaps",
  async (status) => {
    const f = await fixture();
    const [original, replacement, other] = f.people;
    assert(original && replacement && other);
    const event = await f.event(f.a.id, new Date(Date.now() + 10 * 86400000));
    await add(`/api/positions/${event.position.id}/request`, {
      personId: original.id,
    });
    const service = await env.db.service.findUniqueOrThrow({
      where: { id: f.service.id },
    });
    const oldToken = tokenFrom(
      await mailText(
        env.mailUrl,
        original.email,
        "Dienstanfrage: " + service.name,
      ),
    );
    expect(
      (
        await call(
          "/api/service-link/answer",
          "POST",
          { token: oldToken, answer: "ACCEPTED" },
          false,
        )
      ).ok,
    ).toBe(true);
    const source = await env.db.assignmentAttempt.findFirstOrThrow({
      where: { positionId: event.position.id, state: "ACCEPTED" },
    });
    const expiresAt = new Date(Date.now() + 7 * 86400000);
    const swap = await env.db.swapRequest.create({
      data: {
        positionId: event.position.id,
        sourceAttemptId: source.id,
        offeredById: original.id,
        needsApproval: true,
        status,
        expiresAt,
        replacementId: status === "AWAITING_APPROVAL" ? replacement.id : null,
      },
    });
    const offerTokens = [randomUUID(), randomUUID()] as const;
    const offers = [
      { person: replacement, token: offerTokens[0], first: true },
      { person: other, token: offerTokens[1], first: false },
    ];
    for (const { person, token, first } of offers)
      await env.db.swapOffer.create({
        data: {
          swapId: swap.id,
          personId: person.id,
          digest: digest(token),
          answer: status === "AWAITING_APPROVAL" && first ? "ACCEPTED" : null,
        },
      });
    await env.db.position.update({
      where: { id: event.position.id },
      data: { state: "SWAP_PENDING" },
    });
    const schedule = {
      ...event.schedule,
      startsAt: new Date(Date.now() + 11 * 86400000).toISOString(),
      endsAt: new Date(Date.now() + 11 * 86400000 + 3600000).toISOString(),
    };
    const preview = await json<{
      revision: number;
      assignments: { state: string }[];
    }>(`/api/events/${event.id}/preview-change`, "POST", { schedule });
    expect(preview.assignments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ state: "SWAP_PENDING" }),
      ]),
    );
    await json(`/api/events/${event.id}/change`, "PATCH", {
      schedule,
      expectedRevision: preview.revision,
      reconfirm: true,
    });
    expect(
      await env.db.position.findUnique({ where: { id: event.position.id } }),
    ).toMatchObject({ state: "RECONFIRM_PENDING" });
    expect(
      await env.db.swapRequest.findUnique({ where: { id: swap.id } }),
    ).toMatchObject({
      status: "CANCELED",
      decidedAt: expect.any(Date) as unknown,
    });
    expect(
      await env.db.assignmentAttempt.findUnique({ where: { id: source.id } }),
    ).toMatchObject({
      state: "ACCEPTED",
      answeredAt: source.answeredAt,
      supersededAt: expect.any(Date) as unknown,
    });
    const active = await env.db.assignmentAttempt.findMany({
      where: { positionId: event.position.id, supersededAt: null },
    });
    expect(active).toHaveLength(1);
    const [current] = active;
    assert(current);
    expect(current).toMatchObject({
      personId: original.id,
      state: "REQUESTED",
      reconfirm: true,
      reminderAt: expect.any(Date) as unknown,
      expiresAt: expect.any(Date) as unknown,
    });
    const jobs = await env.db.$queryRaw<{ task: string; startafter: Date }[]>`
      SELECT data->>'task' AS task, start_after AS startafter FROM pgboss.job
      WHERE name = 'gemeinde-service-reminder' AND data->>'id' = ${current.id}
    `;
    expect(jobs).toEqual(
      expect.arrayContaining([
        { task: "expire", startafter: current.expiresAt },
        { task: "remind", startafter: current.reminderAt },
      ]),
    );
    for (const token of offerTokens) {
      const response = await call(
        "/api/service-swap-link/respond",
        "POST",
        { token, answer: "ACCEPTED" },
        false,
      );
      expect(response.status).toBe(410);
    }
    for (const approve of [false, true])
      expect(
        (
          await call(`/api/service-swaps/${swap.id}/approve`, "POST", {
            approve,
          })
        ).status,
      ).toBe(409);
    expect(
      (
        await call(
          "/api/service-link/answer",
          "POST",
          { token: oldToken, answer: "ACCEPTED" },
          false,
        )
      ).status,
    ).toBe(410);
    expect(
      await env.db.position.findUnique({ where: { id: event.position.id } }),
    ).toMatchObject({ state: "RECONFIRM_PENDING" });
    expect(
      await env.db.assignmentAttempt.count({
        where: {
          positionId: event.position.id,
          state: "ACCEPTED",
          supersededAt: null,
        },
      }),
    ).toBe(0);
    const freshToken = tokenFrom(
      await mailText(
        env.mailUrl,
        original.email,
        "Termin geändert: " + event.schedule.title,
      ),
    );
    expect(freshToken).not.toBe(oldToken);
    expect(
      (
        await call(
          "/api/service-link/answer",
          "POST",
          { token: freshToken, answer: "DECLINED" },
          false,
        )
      ).ok,
    ).toBe(true);
    expect(
      await env.db.position.findUnique({ where: { id: event.position.id } }),
    ).toMatchObject({ state: "OPEN" });
  },
);
