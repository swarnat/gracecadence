import type {
  NotificationPage,
  NotificationSetting,
  PushDevices,
} from "@gemeinde/contracts/notifications";
import type { Post, PostPage } from "@gemeinde/contracts/posts";
import { paragraphs } from "@gemeinde/contracts/rich-text";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { mailText } from "./mailbox";
import { apiTest } from "./support/api";
import { runDailyJob } from "./support/daily-job";
import { futureEnd, futureStart, today } from "./support/dates";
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
  client.json(base + "/settings", "PATCH", {
    category: "POST",
    mail,
    push: true,
  });

/** Asks a member for a service at an event three days ahead. */
async function requestedService(name: string) {
  const { id: campusId } = await office.add("/api/admin/directory/campuses", {
    name: "Standort " + name,
  });
  const team = await group("Team " + name, "TEAM", { campusId });
  const reader = await memberOf(team, name);
  const [category, eventGroup, venue] = [
    await office.add("/api/service-categories", { name: "Dienste " + name }),
    await office.add("/api/event-groups", {
      name: "Events " + name,
      campusId,
    }),
    await office.add("/api/venues", {
      name: "Saal " + name,
      campusId,
      room: "Saal",
    }),
  ];
  const service = await office.add("/api/services", {
    name,
    teamId: team.id,
    categoryId: category.id,
  });
  const event = await office.add("/api/events", {
    title: "Gottesdienst",
    venueId: venue.id,
    startsAt: futureStart,
    endsAt: futureEnd,
    eventGroupId: eventGroup.id,
  });
  await office.json(`/api/events/${event.id}/demand`, "PATCH", {
    serviceId: service.id,
    count: 1,
  });
  const position = await env.db.position.findFirstOrThrow({
    where: { eventId: event.id },
  });
  await office.add(`/api/positions/${position.id}/request`, {
    personId: reader.id,
  });
  const attempt = await env.db.assignmentAttempt.findFirstOrThrow({
    where: { positionId: position.id },
  });
  return { attemptId: attempt.id, reader };
}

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
    const service = { category: "SERVICE", mail: null, push: true };
    const task = { category: "TASK", mail: "IMMEDIATE", push: true };
    expect(await never.client.json(base + "/settings")).toEqual([
      { category: "POST", mail: "DAILY", push: true },
      service,
      task,
    ]);
    await chooseMail(never.client, "NEVER");
    await chooseMail(atOnce.client, "IMMEDIATE");
    expect(await never.client.json(base + "/settings")).toEqual([
      { category: "POST", mail: "NEVER", push: true },
      service,
      task,
    ]);
    // The mails about services cannot be turned off.
    const refused = await never.client.call(base + "/settings", "PATCH", {
      ...service,
      mail: "NEVER",
    });
    expect(refused.status).toBe(400);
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

  it("nennt in wartenden E-Mails nur, was noch lesbar ist", async () => {
    const [left, kept] = [
      await group("Verlassene Musik"),
      await group("Bleibende Musik"),
    ];
    const reader = await memberOf(left, "Postleser");
    await member(kept.id, reader.id, roleOf(kept));
    const leaver = await memberOf(left, "Postaustritt");
    const informed = await memberOf(left, "Postgelesen");
    const queued = (personId: string) =>
      env.db.outboundMail.findFirst({
        where: { key: { startsWith: `notification:${personId}:` } },
      });
    await env.smtp.block(true);
    try {
      for (const [target, title] of [
        [left, "Nicht mehr lesbar"],
        [kept, "Weiter lesbar"],
      ] as const) {
        const { id } = await write(target, title);
        await act(id, "publish", { revision: 0 });
        await told(id, reader.id);
      }
      await digest();
      await waitFor(() => queued(reader.id), "Die E-Mail wartet nicht");
      await waitFor(() => queued(leaver.id), "Die E-Mail wartet nicht");
      await waitFor(() => queued(informed.id), "Die E-Mail wartet nicht");
      const { notifications } =
        await informed.client.json<NotificationPage>(base);
      const ids = notifications.map(({ id }) => id);
      await informed.client.json(base + "/read", "PATCH", { ids });
      await leave(left, reader.id);
      await leave(left, leaver.id);
    } finally {
      await env.smtp.block(false);
    }
    const text = await mailText(
      env.mailUrl,
      "postleser@example.test",
      "Bleibende Musik: Weiter lesbar",
    );
    expect(text).not.toContain("Nicht mehr lesbar");
    for (const { id } of [leaver, informed])
      await waitFor(
        async () => (await queued(id))?.canceledAt,
        "Die E-Mail wurde nicht verworfen",
      );
  });

  it("meldet einen früher veröffentlichten Beitrag nicht noch einmal", async () => {
    const music = await group("Musik Vorgezogen");
    const early = await memberOf(music, "Frueheinsteiger");
    const { id } = await write(music, "Doch schon jetzt");
    const publishAt = new Date(Date.now() + 2000).toISOString();
    await act(id, "schedule", { revision: 0, publishAt });
    expect(await act(id, "publish", { revision: 1 })).toBe(200);
    // The readers of now are told before somebody else joins.
    await told(id, early.id);
    const late = await memberOf(music, "Spaeteinsteiger");
    await waitFor(
      () =>
        env.db.$queryRaw<unknown[]>`
          SELECT 1 FROM pgboss.job
          WHERE name = 'gemeinde-post-publication' AND state = 'completed'
            AND data->>'id' = ${id}`.then(([job]) => job),
      "Der geplante Zeitpunkt wurde nicht verarbeitet",
    );
    expect(
      await env.db.notification.count({ where: { personId: late.id } }),
    ).toBe(0);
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

  it("meldet eine Dienstanfrage, solange sie offen ist", async () => {
    const { attemptId, reader } = await requestedService("Glockendienst");
    await told(attemptId, reader.id);
    const [entry] = (await reader.client.json<NotificationPage>(base))
      .notifications;
    expect(entry).toMatchObject({
      category: "SERVICE",
      title: "Dienstanfrage: Glockendienst",
      path: "/meine-dienste",
    });
    // Its own mail goes out at once, so the overview leaves it out.
    await digest();
    expect(await mailed(reader.id)).toBe(0);
    await env.db.assignmentAttempt.update({
      where: { id: attemptId },
      data: { state: "DECLINED" },
    });
    expect(await unread(reader.client)).toBe(0);
  });

  it("verwaltet die Geräte einer Person", async () => {
    const music = await group("Musik Geräte");
    const reader = await memberOf(music, "Geraeteleser");
    const other = await memberOf(music, "Geraetefremd");
    const devices = (client: Client) =>
      client.json<PushDevices>(base + "/devices");
    const subscribe = (client: Client, endpoint: string) =>
      client.call(base + "/devices", "POST", {
        endpoint,
        keys: { p256dh: "p".repeat(87), auth: "a".repeat(22) },
      });
    const endpoint = "https://fcm.googleapis.com/fcm/send/geraet";
    expect((await subscribe(reader.client, endpoint)).status).toBe(201);
    expect(
      (await subscribe(reader.client, "https://127.0.0.1/geheim")).status,
    ).toBe(400);
    const own = await devices(reader.client);
    expect(own.publicKey).toMatch(/^[\w-]{87}$/u);
    expect(own.devices).toMatchObject([{ endpoint }]);
    const { id } = requireFixture(own.devices[0]);
    // Nobody ends the hints of others, but a shared device changes hands.
    await other.client.call(`${base}/devices/${id}`, "DELETE");
    expect((await devices(reader.client)).devices).toHaveLength(1);
    await subscribe(other.client, endpoint);
    expect((await devices(reader.client)).devices).toEqual([]);
    await other.client.call(`${base}/devices/${id}`, "DELETE");
    expect((await devices(other.client)).devices).toEqual([]);
  });
});
