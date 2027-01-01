import type { APIRequestContext } from "@playwright/test";
import { mailText, matchingMail } from "../../apps/api/test/mailbox";
import { expect, mail, signIn, test, url } from "./fixtures";
import { fixtures, get, invite, post, role, type ID } from "./support/api";

/**
 * The acceptance of milestone M6 (docs/ROADMAP.md). The other scenarios are
 * in followups.spec.ts, wiki.spec.ts and newsletters.spec.ts.
 */
const rehearsalText = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Wir treffen uns am Freitag um sieben." },
      ],
    },
  ],
};
const seconds = (count: number) =>
  new Date(Date.now() + count * 1000).toISOString();

async function notices(api: APIRequestContext) {
  const page = await get<{ notifications: object[] }>(
    api,
    "/api/notifications",
  );
  return JSON.stringify(page.notifications);
}
const countIn = (text: string, title: string) => text.split(title).length - 1;

test("meldet eine geplante Probe genau einmal und nur der Musikgruppe", async ({
  api,
  browser,
}) => {
  const { group, person, member } = fixtures(api);
  const music = await group("Musikgruppe M6");
  const youth = await group("Jugendteam M6");
  const [singer, teenager] = [
    await person("Mia", "Musik"),
    await person("Jona", "Jugend"),
  ];
  await member(music.id, singer.id, role(music));
  await member(youth.id, teenager.id, role(youth));
  const singerPage = await browser.newPage();
  await invite(api, singerPage, singer);
  await signIn(singerPage, singer.email);
  const teenagerPage = await browser.newPage();
  await invite(api, teenagerPage, teenager);
  await signIn(teenagerPage, teenager.email);

  const plan = async (title: string) => {
    const { id } = await post(api, "/api/posts", {
      groupId: music.id,
      title,
      text: rehearsalText,
      roleIds: [],
    });
    const response = await api.patch(`${url()}/api/posts/${id}/schedule`, {
      data: { revision: 0, publishAt: seconds(3) },
    });
    await expect(response).toBeOK();
    return { id, title };
  };
  const told = (title: string) =>
    expect
      .poll(async () => countIn(await notices(singerPage.request), title), {
        timeout: 60_000,
      })
      .toBe(1);
  const rehearsal = await plan("Zusätzliches Singen");
  await told(rehearsal.title);
  // Once the next one arrived, a second notice for the first is overdue.
  const notes = await plan("Noten für die Probe");
  await told(notes.title);
  await told(rehearsal.title);
  await singerPage.goto(url() + "/beitraege/" + rehearsal.id);
  await expect(
    singerPage.getByRole("article", { name: rehearsal.title }),
  ).toContainText("Freitag um sieben");

  const hidden = await teenagerPage.request.get(
    `${url()}/api/posts/${rehearsal.id}`,
  );
  expect(hidden.status()).toBe(404);
  const feed = await teenagerPage.request.get(url() + "/api/posts");
  await expect(feed).toBeOK();
  const shown = (await feed.text()) + (await notices(teenagerPage.request));
  for (const title of [rehearsal.title, notes.title])
    expect(shown).not.toContain(title);
  await singerPage.close();
  await teenagerPage.close();
});

test("begrüßt nach der Aufnahme einmal und gibt der Leitung eine Aufgabe", async ({
  api,
  browser,
}) => {
  const { group, person, member } = fixtures(api);
  const choir = await group("Begrüßungschor M6");
  const leader = await person("Lars", "Leitung");
  await member(choir.id, leader.id, role(choir, "Leitung"));
  const leaderPage = await browser.newPage();
  await invite(api, leaderPage, leader);
  const template = await post(api, "/api/mail/templates", {
    name: "Willkommen M6",
    subject: "Willkommen im Chor",
    text: "Hallo {{Vorname}}, schön, dass du da bist!",
  });
  await post(api, "/api/routines", {
    name: "Aufnahme M6",
    trigger: {
      kind: "MEMBERSHIP",
      groupId: choir.id,
      from: "PENDING",
      to: "ACTIVE",
    },
    templateId: template.id,
    followUp: {
      title: "Neue Stimme anrufen",
      note: "",
      dueInDays: 0,
      responsibleId: leader.id,
    },
  });
  const accept = async (guest: ID) => {
    await member(choir.id, guest.id, role(choir), undefined, "PENDING");
    await member(choir.id, guest.id, role(choir));
  };
  const first = await person("Nora", "Neu");
  await accept(first);
  expect(await mailText(mail(), first.email, "Willkommen im Chor")).toBe(
    "Hallo Nora, schön, dass du da bist!",
  );
  await signIn(leaderPage, leader.email, "/aufgaben");
  const tasks = leaderPage.getByRole("article", {
    name: "Neue Stimme anrufen",
  });
  await expect(async () => {
    await leaderPage.reload();
    await expect(tasks).toHaveCount(1, { timeout: 2000 });
  }).toPass();
  await expect(tasks).toContainText("Nora Neu");

  // Saving again starts nothing; the mail to the next guest is the later one.
  await member(choir.id, first.id, role(choir));
  const second = await person("Nils", "Nachher");
  await accept(second);
  await mailText(mail(), second.email, "Willkommen im Chor");
  expect(
    await matchingMail(mail(), first.email, "Willkommen im Chor"),
  ).toHaveLength(1);
  await expect(async () => {
    await leaderPage.reload();
    await expect(tasks.filter({ hasText: "Nils Nachher" })).toHaveCount(1, {
      timeout: 2000,
    });
  }).toPass();
  await expect(tasks).toHaveCount(2);
  await leaderPage.close();
});
