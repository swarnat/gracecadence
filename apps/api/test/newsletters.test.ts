import { randomUUID } from "node:crypto";
import type {
  Newsletter,
  NewsletterIssue,
  NewsletterIssueList,
  NewsletterList,
  NewsletterSubscription,
  OwnNewsletter,
  PublicNewsletters,
} from "@gemeinde/contracts/newsletters";
import { paragraphs } from "@gemeinde/contracts/rich-text";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { mailsTo, mailText, matchingMail } from "./mailbox";
import { apiTest } from "./support/api";
import { runDailyJob } from "./support/daily-job";
import { createClient, tokenFrom } from "./support/http-client";
import { waitFor } from "./support/wait";

const { env, office, person, group, member, grant, invite, login } = apiTest();
const base = "/api/newsletters";
const issues = "/api/newsletter-issues";
const link = "/api/newsletter-link";
const guest = createClient(env);

const newsletter = (name: string, input = {}) =>
  office.add(base, {
    name,
    description: `Neues zu ${name}`,
    groupId: null,
    isPublic: true,
    ...input,
  });
const draft = (id: string, subject: string, input = {}) =>
  office.add(`${base}/${id}/issues`, {
    subject,
    text: paragraphs("Hallo Gemeinde"),
    ...input,
  });
const send = (id: string, revision = 0) =>
  office.call(`${issues}/${id}/send`, "POST", { revision });
const sent = (id: string) =>
  waitFor(async () => {
    const issue = await office.json<NewsletterIssue>(`${issues}/${id}`);
    return issue.state === "SENT" && issue;
  }, "Die Ausgabe ist noch unterwegs.");
const listed = async (id: string) =>
  requireFixture(
    (await office.json<NewsletterList>(base)).newsletters.find(
      (entry: Newsletter) => entry.id === id,
    ),
  );

/** Somebody with an account and the given rights. */
async function account(name: string, groupId?: string) {
  const email = name.toLowerCase() + "@example.test";
  const { id } = await person(name, email);
  await invite(id, email);
  if (groupId) {
    const rights = await group("Rechte " + name, "USER");
    await member(rights.id, id, requireFixture(rights.roles[0]).id);
    await grant(rights.id, "newsletter.manage", "GROUP", groupId);
  }
  return { id, email, client: await login(email) };
}
const order = (newsletterId: string, email: string, input = {}) =>
  guest.call("/api/public/newsletters/subscriptions", "POST", {
    newsletterId,
    email,
    consent: true,
    website: "",
    ...input,
  });
const confirmationOf = (name: string) => `Newsletter „${name}“ bestätigen`;

/** Orders as a guest and confirms with the link from the mail. */
async function subscribed(newsletterId: string, name: string, email: string) {
  expect((await order(newsletterId, email)).status).toBe(200);
  const token = tokenFrom(
    await mailText(env.mailUrl, email, confirmationOf(name)),
  );
  await guest.json(link + "/confirm", "POST", { token });
  return token;
}
const oneClick = (token: string, headers = {}) =>
  fetch(`${env.url}/api/public/newsletters/unsubscribe?token=${token}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      ...headers,
    },
    body: "List-Unsubscribe=One-Click",
  });

describe("Newsletter", () => {
  it("nimmt eine Bestellung ohne Konto erst nach der Bestätigung auf", async () => {
    const name = "Rundbrief Gäste";
    const { id } = await newsletter(name);
    const hidden = await newsletter("Nur intern", { isPublic: false });
    const shown = await guest.json<PublicNewsletters>(
      "/api/public/newsletters",
    );
    const ids = shown.newsletters.map((entry) => entry.id);
    expect(ids).toContain(id);
    expect(ids).not.toContain(hidden.id);
    expect((await order(hidden.id, "x@example.test")).status).toBe(404);
    expect((await order(id, "x@example.test", { consent: false })).status).toBe(
      400,
    );

    const email = "bestellt@example.test";
    // Bots fill in every field.
    expect((await order(id, email, { website: "spam" })).status).toBe(200);
    expect(
      await env.db.newsletterSubscription.count({ where: { email } }),
    ).toBe(0);
    expect((await order(id, "Bestellt@Example.test")).status).toBe(200);
    const token = tokenFrom(
      await mailText(env.mailUrl, email, confirmationOf(name)),
    );
    const open = { token };
    expect(
      await guest.json<NewsletterSubscription>(link + "/preview", "POST", open),
    ).toEqual({ newsletter: name, confirmed: false });
    expect((await listed(id)).subscribers).toEqual({ people: 0, guests: 0 });
    expect((await send((await draft(id, "Zu früh")).id)).status).toBe(400);

    await guest.json(link + "/confirm", "POST", open);
    expect((await listed(id)).subscribers).toEqual({ people: 0, guests: 1 });
    // Who is subscribed already gets no second mail and no hint about it.
    expect((await order(id, email)).status).toBe(200);
    await guest.json(link + "/end", "POST", open);
    expect(
      await env.db.newsletterSubscription.count({ where: { email } }),
    ).toBe(0);
    expect(
      await matchingMail(env.mailUrl, email, confirmationOf(name)),
    ).toHaveLength(1);
    expect((await guest.call(link + "/preview", "POST", open)).status).toBe(
      404,
    );
  });

  it("verschickt eine Ausgabe an jede Adresse genau einmal", async () => {
    const name = "Rundbrief Versand";
    const { id } = await newsletter(name);
    const reader = await account("Rundleser");
    const never = await account("Rundfern");
    await reader.client.json(`${base}/${id}/subscription`, "PUT");
    // The same address once with the account and once as a guest.
    await subscribed(id, name, reader.email);
    await subscribed(id, name, "gast@example.test");

    const issue = await draft(id, "Neues im Advent");
    expect((await send(issue.id, 3)).status).toBe(409);
    expect((await send(issue.id)).status).toBe(200);
    expect((await send(issue.id, 1)).status).toBe(409);
    await sent(issue.id);
    const text = await mailText(
      env.mailUrl,
      "gast@example.test",
      "Neues im Advent",
    );
    expect(text).toContain("Hallo Gemeinde");
    await mailText(env.mailUrl, reader.email, "Neues im Advent");
    expect(
      await matchingMail(env.mailUrl, reader.email, "Neues im Advent"),
    ).toHaveLength(1);
    expect(
      await matchingMail(env.mailUrl, never.email, "Neues im Advent"),
    ).toEqual([]);

    // An interrupted issue continues without a second mail to anybody.
    await env.db.newsletterIssue.update({
      where: { id: issue.id },
      data: { state: "SENDING", reachedId: null, updatedAt: new Date(0) },
    });
    await runDailyJob(env.databaseUrl, "gemeinde-newsletter-upkeep");
    await sent(issue.id);
    expect((await listed(id)).subscribers).toEqual({ people: 1, guests: 2 });
    const marker = await draft(id, "Danach");
    await send(marker.id);
    await mailText(env.mailUrl, reader.email, "Danach");
    expect(
      await matchingMail(env.mailUrl, reader.email, "Neues im Advent"),
    ).toHaveLength(1);

    // One link ends both ways to the address, and only those.
    const token = tokenFrom(
      await mailText(env.mailUrl, reader.email, "Danach"),
    );
    await guest.json(link + "/end", "POST", { token });
    expect((await listed(id)).subscribers).toEqual({ people: 0, guests: 1 });
  });

  it("behält Abo und Abmeldelink beim Zusammenführen von Personen", async () => {
    const { id } = await newsletter("Rundbrief Dublette");
    const twin = await account("Rundzwilling");
    await twin.client.json(`${base}/${id}/subscription`, "PUT");
    const before = await env.db.newsletterSubscription.findFirstOrThrow({
      where: { newsletterId: id },
    });
    const kept = await person("Rundbleibt", "rundbleibt@example.test");
    await office.json(`/api/people/${kept.id}/merge`, "POST", {
      sourceId: twin.id,
      takeFromSource: [],
    });
    expect(
      await env.db.newsletterSubscription.findMany({
        where: { newsletterId: id },
      }),
    ).toEqual([{ ...before, personId: kept.id }]);
  });

  it("beendet Abos auch, wenn der Newsletter eingestellt ist", async () => {
    const name = "Rundbrief Ende";
    const { id } = await newsletter(name);
    const reader = await account("Rundende");
    await reader.client.json(`${base}/${id}/subscription`, "PUT");
    const token = await subscribed(id, name, "rundende-gast@example.test");
    expect((await order(id, "rundspaet@example.test")).status).toBe(200);
    const late = tokenFrom(
      await mailText(
        env.mailUrl,
        "rundspaet@example.test",
        confirmationOf(name),
      ),
    );
    const change = (path: string, input: object) =>
      office.json(`${base}/${id}${path}`, "PATCH", input);
    await change("", {
      name,
      description: "",
      groupId: null,
      isPublic: false,
      revision: 0,
    });
    // Whoever had not confirmed yet cannot join an internal newsletter.
    expect(
      (await guest.call(link + "/confirm", "POST", { token: late })).status,
    ).toBe(404);

    await change("/archive", { archived: true, revision: 1 });
    expect(
      await guest.json<NewsletterSubscription>(link + "/preview", "POST", {
        token,
      }),
    ).toEqual({ newsletter: name, confirmed: true });
    const mine = async () =>
      (await reader.client.json<OwnNewsletter[]>(base + "/mine")).find(
        (entry) => entry.id === id,
      );
    expect(await mine()).toMatchObject({ subscribed: true });
    await reader.client.json(`${base}/${id}/subscription`, "DELETE");
    expect(await mine()).toBeUndefined();
  });

  it("verschickt nach dem Fortsetzen keine alten Mails", async () => {
    const { id } = await newsletter("Rundbrief Pause");
    await subscribed(id, "Rundbrief Pause", "rundpause@example.test");
    const issue = await draft(id, "Abgebrochen");
    await send(issue.id);
    await sent(issue.id);
    const waiting = await env.db.outboundMail.create({
      data: {
        key: `newsletter:${issue.id}:${randomUUID()}`,
        encrypted: "sealed",
      },
    });
    const archive = (archived: boolean, revision: number) =>
      office.json(`${base}/${id}/archive`, "PATCH", { archived, revision });
    await archive(true, 0);
    await archive(false, 1);
    const mail = await env.db.outboundMail.findUniqueOrThrow({
      where: { id: waiting.id },
    });
    expect(mail).toMatchObject({ sentAt: null, encrypted: "" });
    expect(mail.canceledAt).not.toBeNull();
  });

  it("beendet mit einem Klick nur dieses Abo", async () => {
    const [name, other] = ["Rundbrief Abmelden", "Rundbrief Bleibt"];
    const [first, second] = [await newsletter(name), await newsletter(other)];
    const reader = await account("Abmelder");
    const choir = await group("Abmeldechor");
    await member(choir.id, reader.id, requireFixture(choir.roles[0]).id);
    for (const { id } of [first, second])
      await reader.client.json(`${base}/${id}/subscription`, "PUT");
    await subscribed(first.id, name, "zweiter@example.test");

    const issue = await draft(first.id, "Mit Abmeldelink");
    await send(issue.id);
    const token = tokenFrom(
      await mailText(env.mailUrl, reader.email, "Mit Abmeldelink"),
    );
    const [message] = await matchingMail(
      env.mailUrl,
      reader.email,
      "Mit Abmeldelink",
    );
    const headers = (await (
      await fetch(
        `${env.mailUrl}/api/v1/message/${requireFixture(message).ID}/headers`,
      )
    ).json()) as Record<string, string[]>;
    expect(headers["List-Unsubscribe-Post"]).toEqual([
      "List-Unsubscribe=One-Click",
    ]);
    expect(headers["List-Unsubscribe"]?.[0]).toContain(
      "/api/public/newsletters/unsubscribe?token=" + token,
    );

    // Opening the address in a browser ends nothing yet.
    const page = await fetch(
      `${env.url}/api/public/newsletters/unsubscribe?token=${token}`,
      { redirect: "manual" },
    );
    expect(page.headers.get("location")).toBe(
      "/oeffentlich/newsletter/abo#token=" + token,
    );

    // A page of somebody else cannot do it in a browser.
    expect(
      (await oneClick(token, { origin: "https://fremd.example" })).status,
    ).toBe(403);
    expect((await oneClick(token)).status).toBe(200);
    expect((await oneClick(token)).status).toBe(200);
    const mine = await reader.client.json<OwnNewsletter[]>(base + "/mine");
    const subscribedTo = (id: string) =>
      mine.find((entry) => entry.id === id)?.subscribed;
    expect(subscribedTo(first.id)).toBe(false);
    expect(subscribedTo(second.id)).toBe(true);
    expect(
      await env.db.membership.count({
        where: { personId: reader.id, groupId: choir.id, state: "ACTIVE" },
      }),
    ).toBe(1);

    const next = await draft(first.id, "Nach der Abmeldung");
    await send(next.id);
    await mailText(env.mailUrl, "zweiter@example.test", "Nach der Abmeldung");
    await sent(next.id);
    expect(
      await matchingMail(env.mailUrl, reader.email, "Nach der Abmeldung"),
    ).toEqual([]);
  });

  it("zeigt Bilder erst, wenn die Ausgabe verschickt ist", async () => {
    const team = await group("Rundbriefteam");
    const foreign = await group("Rundbrieffremd");
    const photo = await sharp({
      create: { width: 900, height: 300, channels: 3, background: "orange" },
    })
      .png()
      .toBuffer();
    const upload = async (groupId: string) => {
      const body = new FormData();
      body.set("groupId", groupId);
      body.set("image", new Blob([Uint8Array.from(photo)]), "Fest.png");
      const response = await office.call("/api/images", "POST", body);
      return ((await response.json()) as { id: string }).id;
    };
    const [own, other] = [await upload(team.id), await upload(foreign.id)];
    const withImage = (imageId: string) => ({
      text: {
        type: "doc",
        content: [
          {
            type: "image",
            attrs: {
              imageId,
              alt: "Sommerfest",
              caption: "",
              width: "full",
              place: "center",
            },
          },
        ],
      },
    });
    const name = "Rundbrief Bilder";
    const { id } = await newsletter(name, { groupId: team.id });
    expect(
      (
        await office.call(`${base}/${id}/issues`, "POST", {
          subject: "Fremdes Bild",
          ...withImage(other),
        })
      ).status,
    ).toBe(400);
    const issue = await draft(id, "Mit Bild", withImage(own));
    const address = `/api/public/newsletter-images/${issue.id}/${own}`;
    expect((await guest.call(address)).status).toBe(404);

    await office.json(`${issues}/${issue.id}/test`, "POST");
    const admin = await env.db.person.findFirstOrThrow({
      where: { email: "buero@example.test" },
    });
    await mailText(env.mailUrl, requireFixture(admin.email), "[Test] Mit Bild");

    // The test carries the image itself, as nobody else may load it yet.
    const [test] = await matchingMail(
      env.mailUrl,
      "buero@example.test",
      "[Test] Mit Bild",
    );
    const parts = (await (
      await fetch(`${env.mailUrl}/api/v1/message/${requireFixture(test).ID}`)
    ).json()) as { HTML: string; Inline: { ContentID: string }[] };
    expect(parts.HTML).toContain("cid:" + own);
    expect(parts.Inline).toMatchObject([{ ContentID: own }]);

    await subscribed(id, name, "bilder@example.test");
    await send(issue.id);
    await sent(issue.id);
    // Mail programs load all images of a gallery at once.
    const loads = await Promise.all(
      Array.from({ length: 24 }, () => guest.call(address)),
    );
    expect(loads.map(({ status }) => status)).toEqual(Array(24).fill(200));
    const image = await guest.call(address);
    expect(image.headers.get("content-type")).toBe("image/jpeg");
    expect((await sharp(await image.arrayBuffer()).metadata()).format).toBe(
      "jpeg",
    );
    expect(
      (await guest.call(`/api/public/newsletter-images/${issue.id}/${other}`))
        .status,
    ).toBe(404);
    expect(await office.json(`/api/images/${own}/uses`)).toMatchObject([
      { kind: "newsletter", title: "Mit Bild", locked: false },
    ]);
  });

  it("lässt nur Zuständige verwalten", async () => {
    const [own, other] = [await group("Briefkreis"), await group("Briefband")];
    const mine = await newsletter("Kreisbrief", { groupId: own.id });
    const foreign = await newsletter("Bandbrief", { groupId: other.id });
    const { client } = await account("Rundbriefleitung", own.id);
    const list = await client.json<NewsletterList>(base);
    expect(list.newsletters.map(({ id }) => id)).toEqual([mine.id]);
    expect(list).toMatchObject({ parish: false, groups: [{ id: own.id }] });
    expect((await client.call(`${base}/${foreign.id}/issues`)).status).toBe(
      404,
    );
    const issue = await draft(foreign.id, "Fremd");
    expect((await client.call(`${issues}/${issue.id}`)).status).toBe(404);
    expect(
      (await client.call(`${issues}/${issue.id}/send`, "POST", { revision: 0 }))
        .status,
    ).toBe(404);
    const input = {
      name: "Alle",
      description: "",
      groupId: null,
      isPublic: false,
    };
    expect((await client.call(base, "POST", input)).status).toBe(403);

    const theirs = await client.add(`${base}/${mine.id}/issues`, {
      subject: "Eigener",
      text: paragraphs("Text"),
    });
    await client.json(`${issues}/${theirs.id}`, "PATCH", {
      subject: "Geändert",
      text: paragraphs("Text"),
      revision: 0,
    });
    expect(
      (await client.json<NewsletterIssueList>(`${base}/${mine.id}/issues`))
        .issues,
    ).toMatchObject([{ subject: "Geändert", state: "DRAFT", recipients: 0 }]);
    await client.json(`${issues}/${theirs.id}`, "DELETE");
    expect((await client.call(`${issues}/${theirs.id}`)).status).toBe(404);

    const reader = await account("Rundbriefleser");
    expect((await reader.client.call(base)).status).toBe(403);
  });

  it("trägt eine Adresse aus und vergisst unbestätigte Bestellungen", async () => {
    const name = "Rundbrief Pflege";
    const { id } = await newsletter(name);
    // One character differs, which must not count as a wildcard.
    const similar = await account("Aus-getragen");
    await similar.client.json(`${base}/${id}/subscription`, "PUT");
    await office.json(`${base}/${id}/remove-address`, "POST", {
      email: "aus_getragen@example.test",
    });
    expect((await listed(id)).subscribers.people).toBe(1);
    await similar.client.json(`${base}/${id}/subscription`, "DELETE");
    const reader = await account("Ausgetragen");
    await reader.client.json(`${base}/${id}/subscription`, "PUT");
    await office.json(`${base}/${id}/remove-address`, "POST", {
      email: "Ausgetragen@example.test",
    });
    expect((await listed(id)).subscribers.people).toBe(0);

    for (const email of ["alt@example.test", "neu@example.test"])
      expect((await order(id, email)).status).toBe(200);
    await env.db.newsletterSubscription.updateMany({
      where: { email: "alt@example.test" },
      data: { createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) },
    });
    await runDailyJob(env.databaseUrl, "gemeinde-newsletter-upkeep");
    expect(
      await env.db.newsletterSubscription.findMany({
        where: { newsletterId: id },
        select: { email: true },
      }),
    ).toEqual([{ email: "neu@example.test" }]);
    // No address or token of a guest stays behind in the audit log.
    expect(
      JSON.stringify(
        await env.db.auditLog.findMany({
          where: { model: "NewsletterSubscription" },
        }),
      ),
    ).not.toMatch(/alt@example|neu@example/);

    await office.json(`${base}/${id}/archive`, "PATCH", {
      archived: true,
      revision: 0,
    });
    expect((await order(id, "spaet@example.test")).status).toBe(404);
    expect(await mailsTo(env.mailUrl, "spaet@example.test")).toEqual([]);
  });
});
