import { paragraphs } from "@gemeinde/contracts/rich-text";
import type {
  WikiArea,
  WikiOption,
  WikiPage,
  WikiPageList,
  WikiVersionDetail,
  WikiVersionList,
} from "@gemeinde/contracts/wiki";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { apiTest } from "./support/api";
import { futureEnd, futureStart, today } from "./support/dates";

const { env, office, login, person, group, member, grant, invite } = apiTest();
type Client = Pick<typeof office, "json" | "call" | "add">;
type Group = Awaited<ReturnType<typeof group>>;

const base = "/api/wiki";
const roleOf = ({ roles }: Group) => requireFixture(roles[0]).id;
const area = (name: string, groupId: string | null, categories = ["Ablauf"]) =>
  office.add(base + "/areas", {
    name,
    groupId,
    categories: categories.map((category) => ({ name: category })),
  });
const write = (areaId: string, title: string, text = "Text") =>
  office.add(base + "/pages", {
    areaId,
    title,
    text: paragraphs(text),
    categoryId: null,
  });
const save = (
  id: string,
  revision: number,
  text: string,
  client: Client = office,
) =>
  client.call(`${base}/pages/${id}`, "PATCH", {
    title: "Anleitung",
    categoryId: null,
    text: paragraphs(text),
    revision,
  });
const areaNames = async (client: Client) =>
  (await client.json<WikiArea[]>(base + "/areas")).map(({ name }) => name);
const search = async (client: Client, term: string) =>
  (
    await client.json<WikiPageList>(
      `${base}/pages?search=${encodeURIComponent(term)}`,
    )
  ).pages;
const status = async (client: Client, id: string, path = "") =>
  (await client.call(`${base}/pages/${id}${path}`)).status;

/** Signs in a new person who belongs to the group. */
async function memberOf(target: Group, name: string) {
  const email = name.toLowerCase() + "@example.test";
  const { id } = await person(name, email);
  await member(target.id, id, roleOf(target));
  await invite(id, email);
  return { id, client: await login(email) };
}

describe("Wiki", () => {
  it("zeigt einen Bereich nur den Mitgliedern seiner Gruppe", async () => {
    const [welcome, youth] = [
      await group("Begrüßung Wiki"),
      await group("Jugend Wiki"),
    ];
    const reader = await memberOf(welcome, "Wikileser");
    const other = await memberOf(youth, "Wikifremd");
    const team = await area("Begrüßungsdienst", welcome.id);
    const { id } = await write(team.id, "Anleitung Türdienst", "Schlüssel");
    const everybody = await area("Hausordnung", null);
    await write(everybody.id, "Schlüsselregeln", "Für alle");

    expect(await areaNames(reader.client)).toEqual([
      "Begrüßungsdienst",
      "Hausordnung",
    ]);
    expect(
      await reader.client.json<WikiPage>(`${base}/pages/${id}`),
    ).toMatchObject({ title: "Anleitung Türdienst", canEdit: false });
    // Editing and the earlier versions take the right to edit.
    expect(await status(reader.client, id, "/versions")).toBe(403);
    expect((await save(id, 1, "Neu", reader.client)).status).toBe(403);

    expect(await areaNames(other.client)).toEqual(["Hausordnung"]);
    expect(await status(other.client, id)).toBe(404);
    expect(
      (await other.client.call(`${base}/pages?areaId=${team.id}`)).status,
    ).toBe(404);
    // The search finds parts of words, but nothing in hidden areas.
    const titles = async (client: Client) =>
      (await search(client, "schlüss")).map(({ title }) => title);
    expect(await titles(reader.client)).toEqual([
      "Schlüsselregeln",
      "Anleitung Türdienst",
    ]);
    expect(await titles(other.client)).toEqual(["Schlüsselregeln"]);

    await office.add(`/api/groups/${welcome.id}/members`, {
      personId: reader.id,
      roleId: roleOf(welcome),
      state: "LEFT",
      validFrom: today,
    });
    expect(await status(reader.client, id)).toBe(404);
  });

  it("begrenzt das Bearbeiten auf die Gruppe des Rechts", async () => {
    const [sound, choir] = [
      await group("Technik Wiki"),
      await group("Chor Wiki"),
    ];
    const team = await group("Wikirechte", "USER");
    const { client } = await memberOf(team, "Wikitechnik");
    await grant(team.id, "wiki.edit", "GROUP", sound.id);
    const foreign = await area("Chorwissen", choir.id);

    expect(await client.json<WikiOption[]>(base + "/groups")).toEqual([
      { id: sound.id, name: "Technik Wiki" },
    ]);
    const create = (groupId: string | null) =>
      client.call(base + "/areas", "POST", {
        name: "Technikwissen",
        groupId,
        categories: [],
      });
    expect((await create(null)).status).toBe(403);
    expect((await create(choir.id)).status).toBe(403);
    expect((await create(sound.id)).status).toBe(201);
    expect(
      (await client.call(`${base}/areas/${foreign.id}`, "DELETE")).status,
    ).toBe(404);
    // Writing for the wiki includes the images of the group.
    expect((await client.call("/api/images?groupId=" + sound.id)).status).toBe(
      200,
    );
  });

  it("behält Fassungen, stellt sie wieder her und löscht sie endgültig", async () => {
    const sound = await group("Technik Fassungen");
    const { id: areaId } = await area("Mischpult", sound.id);
    const { id } = await write(areaId, "Anleitung", "Regler nach oben");
    expect((await save(id, 1, "Regler nach unten")).status).toBe(200);
    // Somebody else saved in the meantime.
    expect((await save(id, 1, "Veraltet")).status).toBe(409);
    await office.json(`${base}/pages/${id}/restore`, "POST", {
      revision: 2,
      number: 1,
    });

    const page = () => office.json<WikiPage>(`${base}/pages/${id}`);
    const versions = async () =>
      (
        await office.json<WikiVersionList>(`${base}/pages/${id}/versions`)
      ).versions.map(({ number, restoredFrom }) => [number, restoredFrom]);
    expect(await page()).toMatchObject({
      revision: 3,
      text: paragraphs("Regler nach oben"),
    });
    expect(await versions()).toEqual([
      [3, 1],
      [2, null],
      [1, null],
    ]);
    expect(
      await office.json<WikiVersionDetail>(`${base}/pages/${id}/versions/2`),
    ).toMatchObject({
      text: paragraphs("Regler nach unten"),
      previous: { text: paragraphs("Regler nach oben") },
    });

    const audit = async () =>
      JSON.stringify(await env.db.auditLog.findMany()).includes("Regler nach");
    await office.json(`${base}/pages/${id}/versions`, "DELETE");
    expect(await versions()).toEqual([[3, 1]]);
    expect(
      (await office.call(`${base}/areas/${areaId}`, "DELETE")).status,
    ).toBe(409);
    await office.json(`${base}/pages/${id}`, "DELETE");
    expect(await status(office, id)).toBe(404);
    expect(await audit()).toBe(false);
    await office.json(`${base}/areas/${areaId}`, "DELETE");
  });

  it("ordnet Seiten in Kategorien und behält sie ohne", async () => {
    const { id } = await area("Kategorien", null, ["Vorher", "Nachher"]);
    const load = async () =>
      requireFixture(
        (await office.json<WikiArea[]>(base + "/areas")).find(
          (item) => item.id === id,
        ),
      );
    const [before, after] = (await load()).categories;
    await office.add(base + "/pages", {
      areaId: id,
      title: "Aufräumen",
      text: paragraphs("Stühle"),
      categoryId: requireFixture(after).id,
    });
    await office.json(`${base}/areas/${id}`, "PATCH", {
      name: "Kategorien neu",
      revision: 0,
      categories: [{ name: "Zuerst" }, { ...before, name: "Vorab" }],
    });
    expect(await load()).toMatchObject({
      name: "Kategorien neu",
      categories: [{ name: "Zuerst" }, { name: "Vorab" }],
      pages: 1,
    });
    const { pages } = await office.json<WikiPageList>(
      `${base}/pages?areaId=${id}`,
    );
    expect(pages).toMatchObject([{ title: "Aufräumen", category: null }]);
  });

  it("zeigt Eingeteilten die Anleitung zu ihrem Dienst", async () => {
    const { id: campusId } = await office.add("/api/admin/directory/campuses", {
      name: "Standort Anleitung",
    });
    const team = await group("Begrüßung Anleitung", "TEAM", { campusId });
    const foreign = await group("Fremd Anleitung", "TEAM", { campusId });
    const reader = await memberOf(team, "Anleitungsleser");
    const page = await write(
      (await area("Türdienst", team.id)).id,
      "So geht die Tür",
    );
    const hidden = await write(
      (await area("Fremdes Wissen", foreign.id)).id,
      "Geheim",
    );
    const category = await office.add("/api/service-categories", {
      name: "Anleitungen",
    });
    const input = { name: "Tür", teamId: team.id, categoryId: category.id };
    expect(
      (
        await office.call("/api/services", "POST", {
          ...input,
          wikiPageId: hidden.id,
        })
      ).status,
    ).toBe(400);
    expect(
      await office.json<WikiOption[]>(`${base}/options?groupId=${team.id}`),
    ).toContainEqual({ id: page.id, name: "So geht die Tür (Türdienst)" });
    const service = await office.add("/api/services", {
      ...input,
      wikiPageId: page.id,
    });
    // Another team could not read the instructions that the service keeps.
    const moved = await office.call("/api/services/" + service.id, "PATCH", {
      ...input,
      teamId: foreign.id,
    });
    expect(moved.status).toBe(400);

    const eventGroup = await office.add("/api/event-groups", {
      name: "Gottesdienste Anleitung",
      campusId,
    });
    const venue = await office.add("/api/venues", {
      name: "Saal Anleitung",
      room: "Saal",
      campusId,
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
    const mine = () => reader.client.json("/api/my-services");
    expect(await mine()).toMatchObject([
      { instructions: { id: page.id, title: "So geht die Tür" } },
    ]);
    // Changing the service without naming the page keeps the link.
    await office.json("/api/services/" + service.id, "PATCH", input);
    expect(await mine()).toMatchObject([{ instructions: { id: page.id } }]);
    // Somebody who left the team keeps the service but not the instructions.
    const teamMembership = { groupId: team.id, personId: reader.id };
    await env.db.membership.updateMany({
      where: teamMembership,
      data: { validFrom: new Date("2020-01-01"), validTo: new Date(today) },
    });
    expect(await mine()).toMatchObject([{ instructions: null }]);
    await env.db.membership.updateMany({
      where: teamMembership,
      data: { validTo: null },
    });
    // The service stays when its instructions are deleted.
    await office.json(`${base}/pages/${page.id}`, "DELETE");
    expect(await mine()).toMatchObject([{ instructions: null }]);
  });
});
