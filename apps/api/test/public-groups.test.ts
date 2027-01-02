import type {
  ContactSettings,
  FollowUpList,
  PublicContactForm,
} from "@gemeinde/contracts/followups";
import type {
  GroupPublication,
  PublicGroup,
} from "@gemeinde/contracts/group-publication";
import type { PublicOffer } from "@gemeinde/contracts/registrations";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { apiTest } from "./support/api";
import { registrationBuilders } from "./support/registrations";

const test = apiTest();
const { env, office, client, login, person, group, member, grant, invite } =
  test;
const { camp } = registrationBuilders(test);
const visitor = client();
const list = () => visitor.json<PublicGroup[]>("/api/public/groups");
const status = async (path: string) =>
  (await visitor.call("/api/public/" + path)).status;
const publication = (groupId: string) =>
  office.json<GroupPublication>(`/api/groups/${groupId}/publication`);
const blank = {
  published: false,
  description: "",
  meetingTimes: "",
  image: null,
  contact: null,
};
async function save(groupId: string, input: object, by = office) {
  const { revision } = await publication(groupId);
  return by.call(`/api/groups/${groupId}/publication`, "PUT", {
    ...blank,
    revision,
    ...input,
  });
}
async function upload(groupId: string) {
  const photo = await sharp({
    create: { width: 60, height: 40, channels: 3, background: "#f07814" },
  })
    .png()
    .toBuffer();
  const body = new FormData();
  body.set("groupId", groupId);
  body.set("image", new Blob([Uint8Array.from(photo)]), "bild.png");
  return office.json<{ id: string }>("/api/images", "POST", body);
}
async function account(name: string) {
  const email = name.toLowerCase() + "-gruppen@example.test";
  const { id } = await person(name, email);
  await invite(id, email);
  const users = await group("Rechte " + name, "USER");
  await member(users.id, id, requireFixture(users.roles[0]).id);
  return { id, usersId: users.id, client: await login(email) };
}
async function setForm(enabled: boolean) {
  const path = "/api/admin/contact";
  const settings = await office.json<ContactSettings>(path);
  await office.json(path, "PUT", { ...settings, enabled });
}
const ask = (groupId: string, id: string = randomUUID()) =>
  visitor.call("/api/public/contact", "POST", {
    id,
    firstName: "Ina",
    lastName: "Interesse",
    email: "ina@example.test",
    phone: null,
    message: "Kann ich vorbeikommen?",
    campusId: null,
    occasionId: null,
    groupId,
    consent: true,
    website: "",
  });

describe("Öffentliche Gruppen", () => {
  beforeAll(() => setForm(true));
  // Other tests start with the form switched off.
  afterAll(() => setForm(false));

  it("zeigt genau die freigegebenen Angaben, solange die Gruppe aktiv ist", async () => {
    const choir = await group("Öffentlicher Chor", "TEAM");
    expect(await status("groups/" + choir.id)).toBe(404);
    const text = {
      published: true,
      description: "Wir singen gern.",
      meetingTimes: "dienstags um 19 Uhr",
    };
    expect((await save(choir.id, text)).status).toBe(200);
    expect((await list()).filter(({ id }) => id === choir.id)).toEqual([
      {
        id: choir.id,
        name: "Öffentlicher Chor",
        type: expect.any(String) as string,
        description: text.description,
        meetingTimes: text.meetingTimes,
        campus: null,
        image: null,
        contact: null,
      },
    ]);
    await env.db.group.update({
      where: { id: choir.id },
      data: { state: "ENDED" },
    });
    expect(await status("groups/" + choir.id)).toBe(404);
    expect(await status("groups/" + randomUUID())).toBe(404);
  });

  it("verlangt das Recht für die Gruppe und nimmt keine Benutzergruppe", async () => {
    const team = await group("Freigabeteam", "TEAM");
    const other = await group("Anderes Team", "TEAM");
    const users = await group("Geheime Benutzer", "USER");
    const editor = await account("Freigebende");
    await grant(editor.usersId, "group.edit", "GROUP", team.id);
    const publish = (id: string) =>
      save(id, { published: true }, editor.client);
    expect((await publish(team.id)).status).toBe(403);
    await grant(editor.usersId, "public.publish", "GROUP", team.id);
    expect((await publish(team.id)).status).toBe(200);
    // Without `person.read` one may still name oneself, but nobody else.
    const contact = (personId: string) =>
      save(
        team.id,
        { contact: { personId, nameVisible: false } },
        editor.client,
      );
    const { id: strangerId } = await account("Unbekannte");
    expect((await contact(strangerId)).status).toBe(400);
    expect((await contact(editor.id)).status).toBe(200);
    expect((await publish(other.id)).status).toBe(403);
    expect(
      (
        await office.call(`/api/groups/${users.id}/publication`, "PUT", {
          ...blank,
          published: true,
          revision: 0,
        })
      ).status,
    ).toBe(403);
  });

  it("gibt nur das gewählte Bild frei und warnt vor dem Löschen", async () => {
    const team = await group("Bildteam", "TEAM");
    const chosen = await upload(team.id);
    const internal = await upload(team.id);
    const image = { id: chosen.id, alt: "Der Chor beim Sommerfest" };
    await save(team.id, { image });
    expect(await status("images/" + chosen.id)).toBe(404);
    expect((await save(team.id, { published: true, image })).status).toBe(200);
    const shown = await visitor.call("/api/public/images/" + chosen.id);
    expect(shown.status).toBe(200);
    expect(shown.headers.get("content-type")).toBe("image/webp");
    expect(await status("images/" + internal.id)).toBe(404);

    const helper = await account("Bildhelferin");
    await grant(helper.usersId, "post.edit", "GROUP", team.id);
    expect(
      (await helper.client.call("/api/images/" + chosen.id, "DELETE")).status,
    ).toBe(409);
    await office.json("/api/images/" + chosen.id, "DELETE");
    expect(await status("images/" + chosen.id)).toBe(404);
    expect((await publication(team.id)).image).toBeNull();

    const foreign = await group("Fremdes Bildteam", "TEAM");
    expect(
      (await save(foreign.id, { image: { id: internal.id, alt: "Fremd" } }))
        .status,
    ).toBe(400);
  });

  it("ergänzt Angebote um Bild und Kontakt ohne zweite Freigabe", async () => {
    const offer = await camp("Bildfreizeit", 5);
    const leader = await account("Freizeitleitung");
    const { id } = await upload(offer.groupId);
    const profile = {
      image: { id, alt: "Zelte am See" },
      contact: { personId: leader.id, nameVisible: false },
    };
    expect(
      (await save(offer.groupId, { ...profile, published: true })).status,
    ).toBe(400);
    expect((await save(offer.groupId, profile)).status).toBe(200);
    expect(await status("images/" + id)).toBe(404);
    await office.json(`/api/offers/${offer.id}/publication`, "PATCH", {
      published: true,
    });
    expect(await status("images/" + id)).toBe(200);
    const shown = await visitor.json<PublicOffer>(
      "/api/public/offers/" + offer.id,
    );
    expect(shown.image).toMatchObject(profile.image);
    expect(shown.contact).toEqual({ groupId: offer.groupId, name: null });
    expect(await list()).not.toContainEqual(
      expect.objectContaining({ id: offer.groupId }),
    );
    expect((await ask(offer.groupId)).status).toBe(200);
  });

  it("zählt Bilder getrennt von den Seiten", async () => {
    await env.db.rateBucket.deleteMany();
    await status("images/" + randomUUID());
    await status("groups");
    const buckets = await env.db.rateBucket.findMany();
    expect(buckets.map(({ count }) => count)).toEqual([1, 1]);
  });

  it("lädt für die Vorschau nur so viele Gruppen wie verlangt", async () => {
    for (const name of ["Vorschaukreis", "Vorschauchor"])
      expect(
        (await save((await group(name, "TEAM")).id, { published: true }))
          .status,
      ).toBe(200);
    const limited = await visitor.json("/api/public/groups?limit=1");
    expect(limited).toHaveLength(1);
    expect((await visitor.call("/api/public/groups?limit=0")).status).toBe(400);
  });

  it("leitet eine Anfrage genau einmal an die Kontaktperson", async () => {
    const circle = await group("Kontaktkreis", "TEAM");
    const leader = await account("Kontaktperson");
    const contact = { personId: leader.id, nameVisible: false };
    expect((await ask(circle.id)).status).toBe(400);
    await save(circle.id, { published: true, contact });

    const answer = await visitor.call("/api/public/groups/" + circle.id);
    const body = await answer.text();
    expect(body).not.toContain(leader.id);
    expect(body).not.toContain("Kontaktperson");
    expect(body).not.toContain("example.test");
    const form = await visitor.json<PublicContactForm>(
      "/api/public/contact?groupId=" + circle.id,
    );
    expect(form).toMatchObject({ group: "Kontaktkreis", campuses: [] });

    const id = randomUUID();
    expect((await ask(circle.id, id)).status).toBe(200);
    expect((await ask(circle.id, id)).status).toBe(200);
    const tasks = async () =>
      (await leader.client.json<FollowUpList>("/api/follow-ups")).followUps;
    expect(await tasks()).toMatchObject([
      { id, title: "Kontaktanfrage: Kontaktkreis" },
    ]);

    await save(circle.id, {
      published: true,
      contact: { ...contact, nameVisible: true },
    });
    const [shown] = (await list()).filter(({ id }) => id === circle.id);
    expect(shown?.contact?.name).toContain("Kontaktperson");

    // Without an account the rules of the contact form apply.
    await env.db.userAccount.update({
      where: { personId: leader.id },
      data: { archivedAt: new Date() },
    });
    expect((await publication(circle.id)).contact?.reachable).toBe(false);
    const late = randomUUID();
    expect((await ask(circle.id, late)).status).toBe(200);
    expect(
      await env.db.followUp.findUniqueOrThrow({ where: { id: late } }),
    ).toMatchObject({ responsibleId: null });
  });

  it("vergisst eine gelöschte Kontaktperson und folgt einer Zusammenführung", async () => {
    const circle = await group("Löschkreis", "TEAM");
    const leader = await account("Loeschkontakt");
    const twin = await person("Löschzwilling", "zwilling@example.test");
    await save(circle.id, {
      published: true,
      contact: { personId: leader.id, nameVisible: true },
    });
    await env.db.groupContact.update({
      where: { groupId: circle.id },
      data: { personId: twin.id },
    });
    await office.json(`/api/people/${leader.id}/merge`, "POST", {
      sourceId: twin.id,
      takeFromSource: [],
    });
    expect((await publication(circle.id)).contact?.person.id).toBe(leader.id);
    await office.json(`/api/people/${leader.id}/archive`, "PATCH", {
      archived: true,
    });
    await office.json("/api/people/" + leader.id, "DELETE");
    expect((await publication(circle.id)).contact).toBeNull();
    const logged = await env.db.auditLog.findMany({
      where: { model: "GroupContact" },
    });
    expect(JSON.stringify(logged)).not.toContain(leader.id);
  });
});
