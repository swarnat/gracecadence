import type { ScreenIssued, ScreenView } from "@gemeinde/contracts/screens";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { coverFixture } from "./document-fixtures";
import { apiTest } from "./support/api";
import { berlinAt, dayAfter } from "./support/dates";

const { env, office, client, person, group, member, grant, invite, login } =
  apiTest();
const visitor = client();
const view = (token: string) =>
  visitor.call("/api/public/screens/view", "POST", { token });
const shown = (token: string) =>
  visitor.json<ScreenView>("/api/public/screens/view", "POST", { token });
const image = (token: string, announcementId: string) =>
  visitor.call("/api/public/screens/image", "POST", { token, announcementId });
const input = { name: "Foyer", days: 7, announcements: false };

async function place(label: string) {
  const { id: campusId } = await office.add("/api/admin/directory/campuses", {
    name: label,
  });
  const venue = await office.add("/api/venues", {
    name: label,
    room: "Saal",
    campusId,
  });
  const eventGroup = await office.add("/api/event-groups", {
    name: label,
    campusId,
  });
  async function event(title: string, offset: number, published = true) {
    const { id } = await office.add("/api/events", {
      title,
      venueId: venue.id,
      eventGroupId: eventGroup.id,
      startsAt: berlinAt(offset, "10:00").toISOString(),
      endsAt: berlinAt(offset, "11:00").toISOString(),
    });
    if (published)
      await office.json(`/api/events/${id}/publication`, "PUT", {
        title: null,
        description: "",
        scope: "single",
      });
    return id;
  }
  const create = (fields: object = {}) =>
    office.add<ScreenIssued & { id: string }>("/api/screens", {
      ...input,
      campusId,
      ...fields,
    });
  return { campusId, event, create };
}
const titles = ({ events }: ScreenView) => events.map(({ title }) => title);

describe("foyer screens", () => {
  it("shows published events of its campus until the link is revoked", async () => {
    const north = await place("Foyer Nord");
    const south = await place("Foyer Süd");
    await north.event("Morgen", 1);
    await north.event("Intern", 1, false);
    await north.event("Letzter Tag", 6);
    await north.event("Zu spät", 7);
    await south.event("Nebenan", 1);
    const { screen, token } = await north.create();
    expect(titles(await shown(token))).toEqual(["Morgen", "Letzter Tag"]);

    // Changing the screen keeps its link.
    await office.json("/api/screens/" + screen.id, "PUT", {
      ...input,
      campusId: null,
      days: 2,
    });
    expect(titles(await shown(token))).toEqual(
      expect.arrayContaining(["Morgen", "Nebenan"]),
    );

    await office.json(`/api/screens/${screen.id}/revoke`, "POST");
    expect((await view(token)).status).toBe(404);
    expect((await view(randomUUID())).status).toBe(404);
    expect(
      (await office.json<{ id: string }[]>("/api/screens")).map(({ id }) => id),
    ).not.toContain(screen.id);
  });

  it("stores and logs only a digest of the link", async () => {
    const { create } = await place("Foyer Digest");
    const { screen, token } = await create();
    const stored = await env.db.screen.findUniqueOrThrow({
      where: { id: screen.id },
    });
    const log = await env.db.auditLog.findMany({
      where: { model: "Screen", recordId: screen.id },
    });
    expect(log).toHaveLength(1);
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(JSON.stringify(log)).not.toContain(token);
    expect(JSON.stringify(log)).not.toContain(stored.digest);
    expect(JSON.stringify(await office.json("/api/screens"))).not.toContain(
      token,
    );
  });

  it("gives out announcements only through a screen that shows them", async () => {
    const { create } = await place("Foyer Bild");
    const body = new FormData();
    body.set("deleteOn", dayAfter(3));
    body.set(
      "image",
      new Blob([Uint8Array.from(coverFixture(192))], { type: "image/png" }),
      "basar.png",
    );
    const { id } = await office.add("/api/announcements", body);
    const plain = await create();
    const { token } = await create({ announcements: true });
    expect((await shown(plain.token)).announcements).toEqual([]);
    expect((await image(plain.token, id)).status).toBe(404);
    expect((await shown(token)).announcements).toEqual([
      { id, deleteOn: dayAfter(3) },
    ]);
    const response = await image(token, id);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");

    await office.json("/api/announcements/" + id, "DELETE");
    expect((await shown(token)).announcements).toEqual([]);
    expect((await image(token, id)).status).toBe(404);
  });

  it("keeps to the campus of the right and asks for the right to announce", async () => {
    const north = await place("Foyer Recht");
    const south = await place("Foyer Fremd");
    const foreign = await south.create();
    const email = "foyer@example.test";
    const { id } = await person("Foyer", email);
    await invite(id, email);
    const users = await group("Foyergruppe", "USER");
    await member(users.id, id, requireFixture(users.roles[0]).id);
    await grant(users.id, "public.publish", "CAMPUS", north.campusId);
    const helper = await login(email);
    const create = async (campusId: string | null, announcements = false) =>
      (
        await helper.call("/api/screens", "POST", {
          ...input,
          campusId,
          announcements,
        })
      ).status;
    expect(await create(north.campusId)).toBe(201);
    expect(await create(south.campusId)).toBe(403);
    expect(await create(null)).toBe(403);
    expect(await create(north.campusId, true)).toBe(403);
    const listed =
      await helper.json<{ campusId: string | null }[]>("/api/screens");
    expect(listed.map(({ campusId }) => campusId)).toEqual([north.campusId]);
    const offered = async () =>
      (
        await helper.json<{ campuses: { id: string }[] }>("/api/directory")
      ).campuses.map((campus) => campus.id);
    expect(await offered()).toEqual([north.campusId]);
    expect(
      (await helper.call(`/api/screens/${foreign.screen.id}/revoke`, "POST"))
        .status,
    ).toBe(403);
    await grant(users.id, "public.publish");
    expect(await offered()).toEqual(
      expect.arrayContaining([north.campusId, south.campusId]),
    );
  });
});

describe("websites that may embed", () => {
  it("lists, allows and blocks a website for the administration", async () => {
    const path = "/api/admin/embed-origins";
    const allow = (website: string) => office.call(path, "POST", { website });
    expect((await allow("https://*.gemeinde.example")).status).toBe(400);
    const first = await allow("https://www.gemeinde.example/aktuell");
    expect(first.status).toBe(201);
    const entry = (await first.json()) as { id: string; origin: string };
    expect(entry.origin).toBe("https://www.gemeinde.example");
    // Allowing it twice leaves one entry.
    expect(await (await allow("https://www.gemeinde.example")).json()).toEqual(
      entry,
    );
    expect(await office.json(path)).toEqual([entry]);
    await office.json(path + "/" + entry.id, "DELETE");
    expect(await office.json(path)).toEqual([]);
    expect((await office.call(path + "/" + entry.id, "DELETE")).status).toBe(
      404,
    );
  });
});
