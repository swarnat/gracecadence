import { randomUUID } from "node:crypto";
import type { FollowUpList } from "@gemeinde/contracts/followups";
import type {
  Routine,
  RoutineInput,
  RoutineOptions,
  RoutinePreview,
  RoutineRun,
} from "@gemeinde/contracts/routines";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { mailText, matchingMail } from "./mailbox";
import { apiTest } from "./support/api";
import { runDailyJob } from "./support/daily-job";
import { dayAfter, today } from "./support/dates";
import { waitFor } from "./support/wait";

const { env, office, person, group, member, grant, invite, login } = apiTest();
type Group = Awaited<ReturnType<typeof group>>;

const base = "/api/routines";
const unknown = "00000000-0000-4000-8000-000000000000";
const roleOf = ({ roles }: Group) => requireFixture(roles[0]).id;
const join = (target: Group, personId: string, state: string, from = today) =>
  member(target.id, personId, roleOf(target), from, state);
const runsOf = (id: string) => office.json<RoutineRun[]>(`${base}/${id}/runs`);
const template = (name: string, text = "Hallo {{Vorname}}, schön!") =>
  office.add("/api/mail/templates", { name, subject: name, text });
const followUpsOf = async (personId: string) =>
  (
    await office.json<FollowUpList>("/api/follow-ups?personId=" + personId)
  ).followUps.map(({ title, dueOn }) => ({ title, dueOn }));
const outcome = (routineId: string, state: RoutineRun["outcome"], count = 1) =>
  waitFor(async () => {
    const runs = await runsOf(routineId);
    return runs.filter((run) => run.outcome === state).length === count;
  }, `Es gibt nicht ${count} Ausführungen mit dem Stand ${state}`);

/** Greets everybody whose request is accepted and asks for a call. */
const welcome = (
  target: Group,
  templateId: string | null,
  change: Partial<RoutineInput> = {},
): RoutineInput => ({
  name: "Begrüßung",
  trigger: {
    kind: "MEMBERSHIP",
    groupId: target.id,
    from: "PENDING",
    to: "ACTIVE",
  },
  templateId,
  followUp: {
    title: "Willkommensanruf",
    note: "",
    dueInDays: 3,
    responsibleId: null,
  },
  ...change,
});

describe("Routinen", () => {
  it("begrüßt eine aufgenommene Person genau einmal", async () => {
    const choir = await group("Routinechor");
    const { id: templateId } = await template("Routinegruß");
    const routine = await office.add(base, welcome(choir, templateId));
    const guest = await person("Routinegast");
    await join(choir, guest.id, "PENDING");
    expect(await runsOf(routine.id)).toEqual([]);

    await join(choir, guest.id, "ACTIVE");
    await outcome(routine.id, "DONE");
    expect(
      await mailText(env.mailUrl, "routinegast@example.test", "Routinegruß"),
    ).toBe("Hallo Routinegast, schön!");
    const task = { title: "Willkommensanruf", dueOn: dayAfter(3) };
    expect(await followUpsOf(guest.id)).toEqual([task]);

    // The same state again and another run of the jobs change nothing.
    await join(choir, guest.id, "ACTIVE");
    await runDailyJob(env.databaseUrl, "gemeinde-routine-sweep");
    expect(await runsOf(routine.id)).toMatchObject([
      { outcome: "DONE", person: { id: guest.id } },
    ]);
    expect(await followUpsOf(guest.id)).toEqual([task]);
    expect(
      await matchingMail(
        env.mailUrl,
        "routinegast@example.test",
        "Routinegruß",
      ),
    ).toHaveLength(1);
  });

  it("wartet auf den ersten Tag und prüft dann noch einmal", async () => {
    const choir = await group("Routinezukunft");
    const routine = await office.add(base, welcome(choir, null));
    const [comes, withdraws] = [
      await person("Routinespaeter"),
      await person("Routineabsage"),
    ];
    for (const { id } of [comes, withdraws]) {
      await join(choir, id, "PENDING");
      await join(choir, id, "ACTIVE", dayAfter(5));
    }
    await runDailyJob(env.databaseUrl, "gemeinde-routine-sweep");
    await outcome(routine.id, "WAITING", 2);

    // The day comes, but only one of them is a member by then.
    await env.db.routineRun.updateMany({
      where: { routineId: routine.id },
      data: { dueOn: new Date(today) },
    });
    await env.db.membership.updateMany({
      where: { groupId: choir.id, personId: comes.id, state: "PENDING" },
      data: { archivedAt: new Date() },
    });
    await env.db.membership.updateMany({
      where: { groupId: choir.id, personId: comes.id, state: "ACTIVE" },
      data: { validFrom: new Date(today) },
    });
    await runDailyJob(env.databaseUrl, "gemeinde-routine-sweep");
    await outcome(routine.id, "DONE");
    await outcome(routine.id, "SKIPPED");
    expect(await followUpsOf(comes.id)).toHaveLength(1);
    expect(await followUpsOf(withdraws.id)).toEqual([]);
  });

  it("begrüßt einmal, wenn die Aufnahme vorgezogen wird", async () => {
    const choir = await group("Routinevorgezogen");
    const routine = await office.add(base, welcome(choir, null));
    const guest = await person("Routinevorgezogen");
    await join(choir, guest.id, "PENDING");
    await join(choir, guest.id, "ACTIVE", dayAfter(5));
    await join(choir, guest.id, "ACTIVE");
    await outcome(routine.id, "DONE");
    await outcome(routine.id, "WAITING");

    // The former day comes; the person has been a member since before.
    const yesterday = new Date(dayAfter(-1));
    await env.db.membership.updateMany({
      where: { groupId: choir.id, state: "PENDING" },
      data: { archivedAt: new Date() },
    });
    await env.db.membership.updateMany({
      where: { groupId: choir.id, state: "ACTIVE", validFrom: new Date(today) },
      data: { validFrom: yesterday },
    });
    await env.db.routineRun.updateMany({
      where: { routineId: routine.id, outcome: "WAITING" },
      data: { dueOn: new Date(today), createdAt: yesterday },
    });
    await runDailyJob(env.databaseUrl, "gemeinde-routine-sweep");
    await outcome(routine.id, "SKIPPED");
    expect(await followUpsOf(guest.id)).toHaveLength(1);
  });

  it("begrüßt einmal, wenn eine verschobene Aufnahme verspätet geprüft wird", async () => {
    const choir = await group("Routineverschoben");
    const routine = await office.add(base, welcome(choir, null));
    const guest = await person("Routineverschoben");
    // No worker ran between the former day and today, the new one.
    for (const dueOn of [dayAfter(-2), today])
      await env.db.routineRun.create({
        data: {
          routineId: routine.id,
          eventId: randomUUID(),
          personId: guest.id,
          dueOn: new Date(dueOn),
          createdAt: new Date(dayAfter(-4)),
        },
      });
    const membership = { groupId: choir.id, personId: guest.id };
    await env.db.membership.create({
      data: {
        ...membership,
        roleId: roleOf(choir),
        state: "PENDING",
        validFrom: new Date(dayAfter(-4)),
        validTo: new Date(today),
      },
    });
    await env.db.membership.create({
      data: {
        ...membership,
        roleId: roleOf(choir),
        state: "ACTIVE",
        validFrom: new Date(today),
      },
    });
    await runDailyJob(env.databaseUrl, "gemeinde-routine-sweep");
    await outcome(routine.id, "DONE");
    await outcome(routine.id, "SKIPPED");
    expect(
      await env.db.routineRun.findMany({
        where: { routineId: routine.id, outcome: "DONE" },
      }),
    ).toMatchObject([{ dueOn: new Date(today) }]);
    expect(await followUpsOf(guest.id)).toHaveLength(1);
  });

  it("begrüßt eine Person nach dem Zusammenführen nur einmal", async () => {
    const choir = await group("Routinezwilling");
    const routine = await office.add(base, welcome(choir, null));
    const [kept, twin] = [
      await person("Routinebleibt"),
      await person("Routinezwilling"),
    ];
    for (const { id } of [kept, twin]) {
      await join(choir, id, "PENDING");
      await join(choir, id, "ACTIVE", dayAfter(5));
    }
    await outcome(routine.id, "WAITING", 2);
    await office.json(`/api/people/${kept.id}/merge`, "POST", {
      sourceId: twin.id,
      takeFromSource: [],
    });
    await outcome(routine.id, "WAITING");
    await outcome(routine.id, "SKIPPED");
  });

  it("erfasst auch das Ende einer befristeten Mitgliedschaft", async () => {
    const choir = await group("Routineende");
    const goodbye = welcome(choir, null, {
      trigger: {
        kind: "MEMBERSHIP",
        groupId: choir.id,
        from: "ACTIVE",
        to: "LEFT",
      },
    });
    const routine = await office.add(base, goodbye);
    const { id } = await person("Routineende");
    await office.add(`/api/groups/${choir.id}/members`, {
      personId: id,
      roleId: roleOf(choir),
      state: "ACTIVE",
      validFrom: today,
      validTo: dayAfter(5),
    });
    expect(
      await env.db.routineRun.findMany({ where: { routineId: routine.id } }),
    ).toMatchObject([{ outcome: "WAITING", dueOn: new Date(dayAfter(5)) }]);
  });

  it("folgt dem Status einer Person und ruht, wenn sie angehalten ist", async () => {
    const { id: statusId } = await office.add(
      "/api/admin/directory/person-statuses",
      { name: "Routinestatus" },
    );
    const { id } = await office.add(base, {
      ...welcome(await group("Routineohne"), null),
      trigger: { kind: "PERSON_STATUS", from: null, to: statusId },
    });
    const change = (personId: string, body: object) =>
      office.json("/api/people/" + personId, "PATCH", body);
    const first = await person("Routinestand");
    await change(first.id, { statusId });
    await outcome(id, "DONE");
    await change(first.id, { phone: "030 1" });

    await office.json(`${base}/${id}/archive`, "PATCH", { archived: true });
    const second = await person("Routinepause");
    await change(second.id, { statusId });
    expect(await runsOf(id)).toHaveLength(1);
    expect(await followUpsOf(second.id)).toEqual([]);
  });

  it("zeigt in der Vorschau, was geschehen würde, ohne es zu tun", async () => {
    const choir = await group("Routinevorschau");
    const { id: templateId } = await template(
      "Vorschaugruß",
      "{{Vorname}} in {{Gruppe}} {{Telefon}}",
    );
    const guest = await person("Routinevorschau");
    await join(choir, guest.id, "PENDING");
    const preview = await office.json<RoutinePreview>(
      base + "/preview",
      "POST",
      { routine: welcome(choir, templateId), personId: guest.id },
    );
    expect(preview).toMatchObject({
      mail: {
        hasAddress: true,
        subject: "Vorschaugruß",
        text: "Routinevorschau in Routinevorschau ",
        missing: ["Telefon"],
      },
      followUp: { title: "Willkommensanruf", dueOn: dayAfter(3) },
    });
    expect(await followUpsOf(guest.id)).toEqual([]);
    expect(
      await env.db.routineRun.count({ where: { personId: guest.id } }),
    ).toBe(0);
  });

  it("begrenzt Routinen auf die Gruppen mit dem Recht", async () => {
    const own = await group("Routineeigen");
    const other = await group("Routinefremd");
    const foreign = await office.add(base, welcome(other, null));
    const { id } = await person("Routineleitung");
    await invite(id, "routineleitung@example.test");
    const leader = await login("routineleitung@example.test");
    expect(await leader.json(base)).toEqual([]);
    expect((await leader.call(base + "/options")).status).toBe(403);

    const team = await group("Routinerechte", "USER");
    await join(team, id, "ACTIVE");
    await grant(team.id, "routine.manage", "GROUP", own.id);
    const { id: mine } = await leader.add(base, welcome(own, null));
    const listed = await leader.json<Routine[]>(base);
    expect(listed.map((entry) => entry.id)).toEqual([mine]);
    const options = await leader.json<RoutineOptions>(base + "/options");
    expect(options).toMatchObject({
      groups: [{ id: own.id }],
      personStatus: false,
    });
    const refused = async (path: string, method: string, body?: object) =>
      (await leader.call(base + path, method, body)).status;
    expect(await refused("", "POST", welcome(other, null))).toBe(403);
    expect(await refused(`/${foreign.id}/runs`, "GET")).toBe(404);
    expect(
      await refused(`/${foreign.id}/archive`, "PATCH", { archived: true }),
    ).toBe(403);
    // People outside of the group stay unknown.
    const stranger = await person("Routinefremde");
    expect(
      await refused("/preview", "POST", {
        routine: welcome(own, null),
        personId: stranger.id,
      }),
    ).toBe(404);

    const change = (routine: RoutineInput, revision: number) =>
      refused("/" + mine, "PATCH", { ...routine, revision });
    const renamed = welcome(own, null, { name: "Hallo" });
    expect(await change(renamed, 1)).toBe(200);
    expect(await change(renamed, 1)).toBe(409);
    expect(await change(welcome(own, unknown), 2)).toBe(400);
  });

  it("verbirgt Adressen und Zuständige, die man nicht sehen darf", async () => {
    const own = await group("Routinesicht");
    const { id: templateId } = await template(
      "Adressgruß",
      "{{Vorname}}: {{Email}}",
    );
    const boss = await person("Routinechefin", "routinechefin@example.test");
    await invite(boss.id, "routinechefin@example.test");
    const guest = await person("Routinegast", "routinegast@example.test");
    await join(own, guest.id, "ACTIVE");
    const routine = welcome(own, templateId);
    const { id: routineId } = await office.add(base, {
      ...routine,
      followUp: { ...routine.followUp, responsibleId: boss.id },
    });

    const { id } = await person("Routineblick");
    await invite(id, "routineblick@example.test");
    const leader = await login("routineblick@example.test");
    const team = await group("Routineblickrechte", "USER");
    await join(team, id, "ACTIVE");
    await grant(team.id, "routine.manage", "GROUP", own.id);
    await grant(team.id, "person.read", "GROUP", own.id, 2);
    const listed = await leader.json<Routine[]>(base);
    expect(listed).toMatchObject([{ id: routineId, responsible: null }]);
    // Choosing somebody for the preview needs no right to read groups.
    const people = (query: string) =>
      leader.call(base + "/preview-people" + query);
    expect(await (await people("?groupId=" + own.id)).json()).toMatchObject([
      { id: guest.id },
    ]);
    expect((await people("")).status).toBe(403);
    expect((await people("?groupId=" + team.id)).status).toBe(403);
    const shown = () =>
      leader.json<RoutinePreview>(base + "/preview", "POST", {
        routine,
        personId: guest.id,
      });
    expect((await shown()).mail).toMatchObject({
      hasAddress: null,
      text: "Routinegast: ",
      missing: ["Email"],
    });
    await grant(team.id, "person.read", "GROUP", own.id, 3);
    expect((await shown()).mail).toMatchObject({
      hasAddress: true,
      text: "Routinegast: routinegast@example.test",
    });
  });
});
