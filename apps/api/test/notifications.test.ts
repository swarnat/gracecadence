import type {
  NotificationPage,
  NotificationSetting,
} from "@gemeinde/contracts/notifications";
import type { Post, PostPage } from "@gemeinde/contracts/posts";
import { paragraphs } from "@gemeinde/contracts/rich-text";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { apiTest } from "./support/api";
import { runDailyJob } from "./support/daily-job";
import { today } from "./support/dates";
import { waitFor } from "./support/wait";

const { env, office, login, person, group, member, invite } = apiTest();
type Client = Pick<typeof office, "json" | "call">;
type Group = Awaited<ReturnType<typeof group>>;

const base = "/api/notifications";
const digest = () =>
  runDailyJob(env.databaseUrl, "gemeinde-notification-digest");
const roleOf = ({ roles }: Group) => requireFixture(roles[0]).id;

async function memberOf(target: Group, name: string) {
  const email = name.toLowerCase() + "@example.test";
  const { id } = await person(name, email);
  await member(target.id, id, roleOf(target));
  await invite(id, email);
  return { id, client: await login(email) };
}
const leave = (target: Group, personId: string) =>
  office.add(`/api/groups/${target.id}/members`, {
    personId,
    roleId: roleOf(target),
    state: "LEFT",
    validFrom: today,
  });
const write = (target: Group, title: string) =>
  office.add("/api/posts", {
    groupId: target.id,
    title,
    text: paragraphs("Vertraulicher Text"),
    roleIds: [],
  });
const act = async (
  id: string,
  action: "publish" | "schedule",
  body: { revision: number; publishAt?: string | null },
) => (await office.call(`/api/posts/${id}/${action}`, "PATCH", body)).status;
const shown = async (client: Client) =>
  (await client.json<NotificationPage>(base)).notifications.map(
    ({ title, readAt }) => [title, !readAt],
  );
const unread = async (client: Client) =>
  (await client.json<{ notifications: number }>("/api/tasks")).notifications;
/** Notifications that a mail has covered. */
const mailed = (personId: string) =>
  env.db.notification.count({ where: { personId, mailedAt: { not: null } } });
const queuedMails = () =>
  env.db.outboundMail.count({
    where: { key: { startsWith: "notification:" } },
  });
/** The job publishes and notifies after the request. */
const told = (postId: string, personId: string, version = 1) =>
  waitFor(
    () =>
      env.db.notification.findFirst({
        where: { subjectId: postId, personId, version },
      }),
    "Die Benachrichtigung fehlt",
  );
const chooseMail = (client: Client, mail: NotificationSetting["mail"]) =>
  client.json(base + "/settings", "PATCH", { category: "POST", mail });

describe("Benachrichtigungen", () => {
  it("meldet einen neuen Beitrag den Mitgliedern genau einmal", async () => {
    const music = await group("Musik Glocke");
    const reader = await memberOf(music, "Glockenleser");
    const outsider = await memberOf(
      await group("Jugend Glocke"),
      "Glockenfern",
    );
    const { id } = await write(music, "Probe entfällt");
    expect(await act(id, "publish", { revision: 0 })).toBe(200);
    await told(id, reader.id);

    expect(await shown(reader.client)).toEqual([["Probe entfällt", true]]);
    expect(await unread(reader.client)).toBe(1);
    expect(await shown(outsider.client)).toEqual([]);
    await digest();
    const queued = await queuedMails();
    expect(queued).toBeGreaterThan(0);
    await digest();
    expect(await queuedMails()).toBe(queued);
    expect(await mailed(reader.id)).toBe(1);

    // Reading is up to the person; others cannot mark it.
    const read = (client: Client) =>
      client.json(base + "/read", "PATCH", { ids: [id] });
    await read(outsider.client);
    expect(await unread(reader.client)).toBe(1);
    await read(reader.client);
    expect(await shown(reader.client)).toEqual([["Probe entfällt", false]]);
    expect(await unread(reader.client)).toBe(0);

    // A change is announced only on request.
    const change = (revision: number, notify: boolean) =>
      office.json(`/api/posts/${id}`, "PATCH", {
        title: "Probe findet statt",
        text: paragraphs("Text"),
        roleIds: [],
        revision,
        notify,
      });
    await change(1, false);
    expect(await unread(reader.client)).toBe(0);
    await change(2, true);
    await told(id, reader.id, 2);
    expect(await shown(reader.client)).toEqual([["Probe findet statt", true]]);
  });

  it("verbirgt nach dem Austritt Titel, Zähler und E-Mail", async () => {
    const music = await group("Musik Austritt Glocke");
    const reader = await memberOf(music, "Glockenaustritt");
    const { id } = await write(music, "Nur für Mitglieder");
    await act(id, "publish", { revision: 0 });
    await told(id, reader.id);
    await leave(music, reader.id);
    expect(await shown(reader.client)).toEqual([]);
    expect(await unread(reader.client)).toBe(0);
    await digest();
    expect(await mailed(reader.id)).toBe(0);
  });

  it("richtet sich nach der Einstellung für E-Mails", async () => {
    const music = await group("Musik Einstellung");
    const never = await memberOf(music, "Glockenstill");
    const atOnce = await memberOf(music, "Glockensofort");
    expect(await never.client.json(base + "/settings")).toEqual([
      { category: "POST", mail: "DAILY" },
    ]);
    await chooseMail(never.client, "NEVER");
    await chooseMail(atOnce.client, "IMMEDIATE");
    expect(await never.client.json(base + "/settings")).toEqual([
      { category: "POST", mail: "NEVER" },
    ]);
    const { id } = await write(music, "Mit Einstellung");
    await act(id, "publish", { revision: 0 });
    await waitFor(
      async () => (await mailed(atOnce.id)) > 0,
      "Die sofortige E-Mail fehlt",
    );
    await digest();
    expect(await mailed(atOnce.id)).toBe(1);
    expect(await mailed(never.id)).toBe(0);
    expect(await unread(never.client)).toBe(1);
  });

  it("veröffentlicht geplante Beiträge zum Zeitpunkt für die Mitglieder von dann", async () => {
    const music = await group("Musik Planung");
    const reader = await memberOf(music, "Planungsleser");
    const leaver = await memberOf(music, "Planungsaustritt");
    const { id } = await write(music, "Geplantes Programm");
    const at = (seconds: number) =>
      new Date(Date.now() + seconds * 1000).toISOString();
    expect(await act(id, "schedule", { revision: 0, publishAt: at(-60) })).toBe(
      400,
    );
    const publishAt = at(4);
    expect(await act(id, "schedule", { revision: 0, publishAt })).toBe(200);
    const planned = await office.json<PostPage>("/api/posts?state=SCHEDULED");
    expect(planned.posts).toMatchObject([{ id, publishAt }]);
    expect((await reader.client.call("/api/posts/" + id)).status).toBe(404);
    await leave(music, leaver.id);

    await told(id, reader.id);
    const post = await reader.client.json<Post>("/api/posts/" + id);
    expect(post).toMatchObject({
      state: "PUBLISHED",
      publishedAt: publishAt,
      publishAt: null,
    });
    expect(
      await env.db.notification.count({ where: { personId: leaver.id } }),
    ).toBe(0);
  });

  it("nimmt eine Planung zurück", async () => {
    const music = await group("Musik Rücknahme");
    const { id } = await write(music, "Doch nicht");
    const publishAt = new Date(Date.now() + 3_600_000).toISOString();
    await act(id, "schedule", { revision: 0, publishAt });
    expect(await act(id, "schedule", { revision: 1, publishAt: null })).toBe(
      200,
    );
    expect(await office.json<Post>("/api/posts/" + id)).toMatchObject({
      state: "DRAFT",
      publishAt: null,
    });
  });
});
