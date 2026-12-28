import type {
  OfferRegistrations,
  Registration,
  RegistrationForm,
} from "@gemeinde/contracts/registrations";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { mailText } from "./mailbox";
import { apiTest } from "./support/api";
import { tokenFrom, type Client } from "./support/http-client";
import { registrationBuilders, type Camp } from "./support/registrations";

const api = apiTest();
const { env, office, client, login, person, group, member, grant, invite } =
  api;
const { camp, child, parents, body, own, members } = registrationBuilders(api);

const path = (offer: Camp) => `/api/offers/${offer.id}/registrations`;
const request = (offer: Camp, contactId: string, people: string[]) => ({
  ...body(offer, people),
  contactId,
});
const form = (by: Client, offer: Camp, contactId: string) =>
  by.json<RegistrationForm>(`${path(offer)}/form?contactId=${contactId}`);
const names = ({ people }: RegistrationForm) =>
  people.map(({ firstName }) => firstName);

describe("Anmeldung durch das Büro", () => {
  it("meldet Personen ohne Konto an und wahrt die Kapazität", async () => {
    const offer = await camp("Telefon", 1, {
      approval: "MANUAL",
      deadline: "2026-01-01",
    });
    const contact = await person("Tilda", "tilda@example.test");
    const { id: childId } = await child(contact.id, "Timo");
    expect(names(await form(office, offer, contact.id))).toEqual([
      "Tilda",
      "Timo",
    ]);
    const first = request(offer, contact.id, [childId]);
    const register = (input: object) =>
      office.json<Registration[]>(path(offer), "POST", input);
    const saved = await register(first);
    expect(saved).toMatchObject([{ state: "CONFIRMED" }]);
    expect(await register(first)).toEqual(saved);
    expect(await members(offer)).toEqual([childId]);
    expect(
      await register(request(offer, contact.id, [contact.id])),
    ).toMatchObject([{ state: "WAITLISTED" }]);
    const { registrations } = await office.json<OfferRegistrations>(
      path(offer),
    );
    expect(
      registrations.map(({ submittedBy }) => submittedBy.firstName),
    ).toEqual(["Tilda", "Tilda"]);
  });

  it("zeigt die Anmeldung später den Eltern", async () => {
    const offer = await camp("Papier", 3);
    const parent = requireFixture((await parents(1, "Papier"))[0]);
    const { id } = await child(parent.id, "Pia");
    await office.json(path(offer), "POST", request(offer, parent.id, [id]));
    expect((await own(parent.session, offer))?.registrations).toMatchObject([
      { person: { firstName: "Pia" }, state: "CONFIRMED" },
    ]);
    const attempt = request(offer, parent.id, [parent.id]);
    expect(
      (await parent.session.call(path(offer), "POST", attempt)).status,
    ).toBe(403);
  });

  it("nennt nur Personen und Beziehungen, die man sehen darf", async () => {
    const offer = await camp("Sichtbar", 5);
    const contact = await person("Selma", "selma@example.test");
    const { id: visibleId } = await child(contact.id, "Sina");
    const { id: hiddenId } = await child(contact.id, "Sven");
    const circle = await group("Sichtbarer Kreis");
    const role = requireFixture(circle.roles[0]).id;
    for (const id of [contact.id, visibleId]) await member(circle.id, id, role);

    /** Somebody who manages the offer and sees the circle up to a level. */
    const manager = async (label: string, level?: number) => {
      const users = await group("Leitung " + label, "USER");
      const email = label.toLowerCase() + "@example.test";
      const { id } = await person(label, email);
      await member(users.id, id, requireFixture(users.roles[0]).id);
      await grant(users.id, "registration.manage", "GROUP", offer.groupId);
      if (level)
        await grant(users.id, "person.read", "GROUP", circle.id, level);
      await invite(id, email);
      return login(email);
    };
    const blind = await manager("Ohnesicht");
    const basic = await manager("Grundsicht", 1);
    const wide = await manager("Weitsicht", 2);
    const status = async (by: Client, people: string[]) =>
      (await by.call(path(offer), "POST", request(offer, contact.id, people)))
        .status;
    const url = `${path(offer)}/form?contactId=${contact.id}`;
    expect((await blind.call(url)).status).toBe(404);
    expect(await status(blind, [contact.id])).toBe(404);
    expect(names(await form(basic, offer, contact.id))).toEqual(["Selma"]);
    expect(await status(basic, [visibleId])).toBe(403);
    expect(names(await form(wide, offer, contact.id))).toEqual([
      "Selma",
      "Sina",
    ]);
    expect(await status(wide, [hiddenId])).toBe(403);
    expect(await status(wide, [visibleId])).toBe(201);
  });

  it("legt Gäste an und meldet sie an, ohne Personen sehen zu dürfen", async () => {
    const offer = await camp("Papiergäste", 1);
    const users = await group("Gästeleitung", "USER");
    const email = "gaesteleitung@example.test";
    const { id } = await person("Gesa", email);
    await member(users.id, id, requireFixture(users.roles[0]).id);
    await grant(users.id, "registration.manage", "GROUP", offer.groupId);
    await invite(id, email);
    const leader = await login(email);
    const url = path(offer) + "/guests";
    expect(
      await leader.json<RegistrationForm>(path(offer) + "/form"),
    ).toMatchObject({ people: [], roles: [{ id: offer.guest }] });
    const guests = (firstName: string, address: string | null) => ({
      id: crypto.randomUUID(),
      contact: { firstName, lastName: "Papier", email: address, phone: null },
      entries: [
        { person: null, birthDate: null, roleId: offer.guest, values: {} },
      ],
    });
    const first = guests("Gregor", null);
    const saved = await leader.json<Registration[]>(url, "POST", first);
    expect(saved).toMatchObject([
      { state: "CONFIRMED", person: { firstName: "Gregor" } },
    ]);
    expect(await leader.json(url, "POST", first)).toEqual(saved);
    const corrected = { ...first.contact, phone: "0123" };
    expect(
      (await leader.call(url, "POST", { ...first, contact: corrected })).status,
    ).toBe(409);
    expect(await members(offer)).toHaveLength(1);
    const { status } = await env.db.person.findUniqueOrThrow({
      where: { id: requireFixture(saved[0]).person.id },
      include: { status: true },
    });
    expect(status?.name).toBe("Gast");

    const family = {
      ...guests("Gerlinde", null),
      entries: [
        ...["Gina", "Gero"].map((firstName) => ({
          person: { firstName, lastName: "Papier" },
          birthDate: null,
          roleId: offer.guest,
          values: {},
          ...(firstName === "Gina" ? { child: true } : {}),
        })),
      ],
    };
    const together = await leader.json<Registration[]>(url, "POST", family);
    expect(together).toHaveLength(2);
    const relations = await env.db.relationship.findMany({
      where: { target: { firstName: "Gerlinde", lastName: "Papier" } },
      select: { kind: true, source: { select: { firstName: true } } },
    });
    expect(relations).toEqual([
      { kind: "PARENT", source: { firstName: "Gina" } },
    ]);
    for (const { id: waitingId } of together)
      await leader.json(`/api/registrations/${waitingId}/cancel`, "POST");

    // Somebody who moves up later can manage the registration with a link.
    const waiting = "gudrun.papier@example.test";
    expect(
      await leader.json(url, "POST", guests("Gudrun", waiting)),
    ).toMatchObject([{ state: "WAITLISTED" }]);
    await leader.json(
      `/api/registrations/${requireFixture(saved[0]).id}/cancel`,
      "POST",
    );
    const token = tokenFrom(
      await mailText(
        env.mailUrl,
        waiting,
        "Anmeldung bestätigt: " + offer.name,
      ),
    );
    expect(
      await client().json("/api/registration-link/preview", "POST", { token }),
    ).toMatchObject({ registrations: [{ state: "CONFIRMED" }] });

    const outsider = requireFixture((await parents(1, "Unbefugt"))[0]);
    expect(
      (await outsider.session.call(url, "POST", guests("Nein", null))).status,
    ).toBe(403);
  });
});
