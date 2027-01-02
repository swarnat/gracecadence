import type {
  Offer,
  OfferGroup,
  PublicOffer,
} from "@gemeinde/contracts/registrations";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { apiTest } from "./support/api";
import type { Client } from "./support/http-client";
import { registrationBuilders, type Camp } from "./support/registrations";

const api = apiTest();
const { office, client, login, person, group, member, grant, invite } = api;
const { camp, body, submit, status, own } = registrationBuilders(api);
const publicPath = "/api/public/offers";
const publish = (by: Client, { id }: Camp, published: boolean) =>
  by.call(`/api/offers/${id}/publication`, "PATCH", { published });

/** Somebody signed in with one right for the group of the offer, if any. */
async function user(label: string, right?: [permission: string, offer: Camp]) {
  const users = await group("Konten " + label, "USER");
  const email = label.toLowerCase() + "@example.test";
  const { id } = await person(label, email);
  await member(users.id, id, requireFixture(users.roles[0]).id);
  if (right) await grant(users.id, right[0], "GROUP", right[1].groupId);
  await invite(id, email);
  return { id, session: await login(email) };
}

describe("Öffentliche Angebote", () => {
  it("zeigt ein Angebot nur, solange es veröffentlicht ist", async () => {
    const offer = await camp("Seefreizeit", 3, { description: "Am See" });
    const visitor = client();
    const url = `${publicPath}/${offer.id}`;
    const listed = async () =>
      (await visitor.json<PublicOffer[]>(publicPath)).some(
        ({ id }) => id === offer.id,
      );
    const hidden = await visitor.call(url);
    expect(hidden.status).toBe(404);
    expect(hidden.headers.get("cache-control")).toBe("no-store");
    expect(await listed()).toBe(false);

    for (const time of ["first", "again"])
      expect((await publish(office, offer, true)).status, time).toBe(200);
    const shown = await visitor.call(url);
    expect(shown.status).toBe(200);
    expect(shown.headers.get("cache-control")).toContain("max-age=60");
    expect(await shown.json()).toEqual({
      campus: null,
      image: null,
      contact: null,
      id: offer.id,
      name: "Seefreizeit",
      type: "Typ Seefreizeit",
      description: "Am See",
      startsOn: "2037-07-10",
      endsOn: "2037-07-17",
      deadline: "2037-05-31",
      approval: "AUTOMATIC",
      minAge: null,
      maxAge: null,
      open: true,
      freePlaces: 3,
      roles: [{ id: offer.guest, name: "Teilnehmer" }],
      fields: [],
    });
    expect(await listed()).toBe(true);

    await publish(office, offer, false);
    expect((await visitor.call(url)).status).toBe(404);
    expect(await listed()).toBe(false);
  });

  it("verlangt das Recht zum Veröffentlichen und eine aktive Gruppe", async () => {
    const offer = await camp("Rechtefreizeit", 3);
    const manager = await user("Verwalterin", ["registration.manage", offer]);
    expect((await publish(manager.session, offer, true)).status).toBe(403);
    expect((await publish(client(), offer, true)).status).toBe(401);
    const publisher = await user("Presse", ["registration.publish", offer]);
    expect(await publisher.session.json<OfferGroup[]>("/api/offers")).toEqual([
      expect.objectContaining({ canRead: false, canPublish: true }),
    ]);
    expect(
      (await publisher.session.call(`/api/offers/${offer.id}/registrations`))
        .status,
    ).toBe(403);
    const answer = await publish(publisher.session, offer, true);
    expect(((await answer.json()) as Offer).published).toBe(true);

    const draft = await camp("Entwurfsfreizeit", 3);
    const { type } = requireFixture(
      (
        await office.json<OfferGroup[]>("/api/offers?groupId=" + draft.groupId)
      )[0],
    );
    await office.json("/api/groups/" + draft.groupId, "PATCH", {
      name: draft.name,
      typeId: type.id,
      state: "DRAFT",
    });
    expect((await publish(office, draft, true)).status).toBe(400);
  });

  it("öffnet die Anmeldung für alle mit Konto", async () => {
    const offer = await camp("Offene Freizeit", 3);
    const { id, session } = await user("Neuling");
    const request = body(offer, [id]);
    expect(await status(session, request)).toBe(403);
    expect(await own(session, offer)).toBeUndefined();
    await publish(office, offer, true);
    expect(await own(session, offer)).toMatchObject({ open: true });
    expect(await submit(session, request)).toMatchObject([
      { state: "CONFIRMED" },
    ]);
    // Registrations stay when the offer is withdrawn.
    await publish(office, offer, false);
    expect(await own(session, offer)).toMatchObject({
      open: false,
      registrations: [{ state: "CONFIRMED" }],
    });
  });
});
