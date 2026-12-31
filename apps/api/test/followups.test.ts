import type {
  ContactSettings,
  FollowUp,
  FollowUpList,
  PublicContactForm,
} from "@gemeinde/contracts/followups";
import type { NotificationPage } from "@gemeinde/contracts/notifications";
import type { PersonLabel } from "@gemeinde/contracts/people";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { apiTest } from "./support/api";
import { runDailyJob } from "./support/daily-job";
import { today } from "./support/dates";

const { env, office, client, login, person, group, member, grant, invite } =
  apiTest();
type Client = Pick<typeof office, "json" | "call" | "add">;

const base = "/api/follow-ups";
const later = "2099-05-04";
const list = async (client: Client, query = "") =>
  (await client.json<FollowUpList>(base + query)).followUps;
const titles = async (client: Client, query = "") =>
  (await list(client, query)).map(({ title }) => title);
const told = async (client: Client) =>
  (await client.json<NotificationPage>("/api/notifications")).notifications.map(
    ({ title }) => title,
  );
const due = async (client: Client) =>
  (await client.json<{ followUps: number }>("/api/tasks")).followUps;
const remind = () =>
  runDailyJob(env.databaseUrl, "gemeinde-follow-up-reminder");

/** Signs in a new person without any right. */
async function account(name: string) {
  const email = name.toLowerCase() + "@example.test";
  const { id } = await person(name, email);
  await invite(id, email);
  return { id, client: await login(email) };
}
const assign = (
  personId: string,
  responsibleId: string | null,
  title: string,
  dueOn = later,
) => office.add(base, { personId, responsibleId, title, dueOn, note: "Bald" });
const findOne = async (client: Client, title: string, query = "") =>
  requireFixture(
    (await list(client, query)).find((entry) => entry.title === title),
  );
const act = (client: Client, { id }: FollowUp, action: string, body: object) =>
  client.call(`${base}/${id}/${action}`, "POST", body);

describe("Begleitung", () => {
  it("führt eine Aufgabe von der Vergabe bis zum Verlauf der Person", async () => {
    const helper = await account("Begleiterin");
    const other = await account("Unbeteiligt");
    const guest = await person("Begleitet", "begleitet@example.test");
    await assign(guest.id, helper.id, "Zum Kaffee einladen");

    expect(await titles(helper.client)).toEqual(["Zum Kaffee einladen"]);
    expect(await told(helper.client)).toEqual(["Zum Kaffee einladen"]);
    expect(await due(helper.client)).toBe(0);
    const task = await findOne(helper.client, "Zum Kaffee einladen");
    // Name and note are enough to know what to do; the rest needs a right.
    expect(task).toMatchObject({
      person: { id: guest.id },
      personVisible: false,
      contact: null,
      canEdit: true,
      canManage: false,
    });

    const result = "Wir waren am Freitag im Café.";
    const body = { revision: task.revision, result };
    expect((await act(other.client, task, "complete", body)).status).toBe(404);
    expect((await act(helper.client, task, "complete", body)).status).toBe(200);
    expect((await act(helper.client, task, "complete", body)).status).toBe(409);
    expect(await titles(helper.client, "?state=OPEN")).toEqual([]);
    expect(await told(helper.client)).toEqual([]);

    const history = "?personId=" + guest.id;
    expect(await list(office, history)).toMatchObject([
      { result, responsible: { id: helper.id } },
    ]);
    expect(await list(other.client, history)).toEqual([]);
    expect((await helper.client.call(base, "POST", {})).status).toBe(400);
  });

  it("erinnert genau einmal, nach dem Verschieben erneut", async () => {
    const helper = await account("Erinnert");
    const guest = await person("Fällig", "faellig@example.test");
    await assign(guest.id, helper.id, "Anrufen", today);
    expect(await due(helper.client)).toBe(1);
    const version = async () =>
      (
        await env.db.notification.findFirstOrThrow({
          where: { personId: helper.id, category: "TASK" },
        })
      ).version;
    expect(await version()).toBe(1);
    await remind();
    expect(await version()).toBe(2);
    await remind();
    expect(await version()).toBe(2);

    const task = await findOne(helper.client, "Anrufen");
    const postpone = (dueOn: string) =>
      act(helper.client, task, "postpone", { revision: task.revision, dueOn });
    expect((await postpone("2020-01-01")).status).toBe(400);
    expect((await postpone(today)).status).toBe(200);
    await remind();
    expect(await version()).toBe(3);
  });

  it("zeigt Begleitungen nur im eigenen Bereich", async () => {
    const [mine, foreign] = [
      await group("Begleitkreis"),
      await group("Fremder Begleitkreis"),
    ];
    const leader = await account("Begleitleitung");
    const rights = await group("Begleitrechte", "USER");
    await member(rights.id, leader.id, requireFixture(rights.roles[0]).id);
    for (const right of ["person.read", "followup.manage"])
      await grant(rights.id, right, "GROUP", mine.id);
    const near = await person("Nah", "nah@example.test");
    const far = await person("Fern", "fern@example.test");
    await member(mine.id, near.id, requireFixture(mine.roles[0]).id);
    await member(foreign.id, far.id, requireFixture(foreign.roles[0]).id);
    await assign(near.id, null, "Für Nah");
    await assign(far.id, null, "Für Fern");

    expect(await titles(leader.client, "?view=UNASSIGNED")).toEqual([
      "Für Nah",
    ]);
    expect(await titles(leader.client, "?view=ALL")).toEqual(["Für Nah"]);
    expect(await told(leader.client)).toEqual(["Für Nah"]);
    expect(await due(leader.client)).toBe(1);
    const input = { title: "Neu", note: "", dueOn: later };
    const create = async (personId: string, responsibleId: string | null) =>
      (
        await leader.client.call(base, "POST", {
          ...input,
          personId,
          responsibleId,
        })
      ).status;
    expect(await create(near.id, leader.id)).toBe(201);
    expect(await create(far.id, leader.id)).toBe(404);
    // Without an account nobody could open it.
    expect(await create(near.id, near.id)).toBe(400);

    const task = await findOne(leader.client, "Für Nah", "?view=UNASSIGNED");
    const { id, title, note, dueOn, revision } = task;
    await leader.client.json(`${base}/${id}`, "PATCH", {
      title,
      note,
      dueOn,
      revision,
      responsibleId: leader.id,
    });
    expect(await titles(leader.client, "?view=UNASSIGNED")).toEqual([]);
    expect((await leader.client.call(`${base}/${id}`, "DELETE")).status).toBe(
      200,
    );
    expect(await titles(office, "?personId=" + near.id)).toEqual(["Neu"]);
  });

  it("zieht beim Zusammenführen mit um", async () => {
    const keep = await person("Bleibt", "bleibt@example.test");
    const drop = await person("Bleibt", "bleibt-doppelt@example.test");
    await assign(drop.id, null, "Umzug");
    await office.json(`/api/people/${keep.id}/merge`, "POST", {
      sourceId: drop.id,
      takeFromSource: [],
    });
    expect(await titles(office, "?personId=" + keep.id)).toEqual(["Umzug"]);
  });
});

describe("Kontaktanfragen", () => {
  const occasionId = randomUUID();
  const form = "/api/admin/contact";
  const request = (input: object = {}) => ({
    id: randomUUID(),
    firstName: "Gustav",
    lastName: "Gast",
    email: "gustav@example.test",
    phone: null,
    message: "Ich möchte mich taufen lassen.",
    campusId: null,
    occasionId: null,
    ...input,
  });
  const send = async (input: object) =>
    (
      await client().call("/api/public/contact", "POST", {
        ...request(),
        consent: true,
        website: "",
        ...input,
      })
    ).status;
  let answering: Awaited<ReturnType<typeof account>>;

  beforeAll(async () => {
    answering = await account("Taufteam");
    expect(await send({})).toBe(404);
    const settings = await office.json<ContactSettings>(form);
    expect(settings.enabled).toBe(false);
    await office.json(form, "PUT", {
      ...settings,
      enabled: true,
      occasions: [{ id: occasionId, name: "Taufe" }],
      routes: [{ campusId: null, occasionId, responsibleId: answering.id }],
    });
  });

  it("legt genau eine Aufgabe für die zuständige Person an", async () => {
    const known = await person("Gustav", "anders@example.test", {
      lastName: "Gast",
    });
    const shown = await client().json<PublicContactForm>("/api/public/contact");
    expect(shown.occasions).toEqual([{ id: occasionId, name: "Taufe" }]);
    const id = randomUUID();
    expect(await send({ id, occasionId })).toBe(200);
    expect(await send({ id, occasionId })).toBe(200);

    const [task, ...others] = await list(answering.client);
    expect(others).toEqual([]);
    expect(task).toMatchObject({
      id,
      title: "Kontaktanfrage: Taufe",
      note: "Ich möchte mich taufen lassen.",
      contact: { email: "gustav@example.test", phone: null },
      personVisible: false,
      // Whoever may not see people learns nothing about them.
      possibleDuplicates: [],
    });
    expect(await told(answering.client)).toEqual(["Kontaktanfrage: Taufe"]);
    const [seen] = await list(office, "?personId=" + task?.person.id);
    expect(seen?.possibleDuplicates).toMatchObject([{ id: known.id }]);
    const stored = await env.db.followUp.findUniqueOrThrow({ where: { id } });
    expect(stored.consent).toBe(shown.consent);
    // The guest gets no mail that somebody else could have asked for.
    expect(
      await env.db.outboundMail.count({
        where: { key: { contains: "gustav" } },
      }),
    ).toBe(0);
  });

  it("landet ohne passende Regel beim Büro", async () => {
    const id = randomUUID();
    expect(await send({ id, lastName: "Regellos" })).toBe(200);
    expect(
      (await list(office, "?view=UNASSIGNED")).map((entry) => entry.id),
    ).toContain(id);
    expect(await told(office)).toContain("Kontaktanfrage");
    expect(await list(answering.client)).toHaveLength(1);
  });

  it("weist unvollständige und automatische Anfragen ab", async () => {
    expect(await send({ consent: false })).toBe(400);
    expect(await send({ email: null })).toBe(400);
    expect(await send({ occasionId: randomUUID() })).toBe(400);
    const id = randomUUID();
    expect(await send({ id, website: "https://spam.example" })).toBe(200);
    expect(await env.db.followUp.count({ where: { id } })).toBe(0);
  });

  it("lässt sich mit dem Recht für Begleitung erfassen", async () => {
    const path = "/api/contact-requests";
    const { status } = await answering.client.call(path, "POST", request());
    expect(status).toBe(403);
    expect((await answering.client.call(path + "/form")).status).toBe(403);
    expect((await answering.client.call(form)).status).toBe(403);
    const input = request({ lastName: "Telefonisch", email: null, phone: "1" });
    await office.json(path, "POST", input);
    const names = await office.json<PersonLabel[]>("/api/people/names");
    expect(names).toContainEqual(
      expect.objectContaining({ lastName: "Telefonisch" }),
    );
  });
});
