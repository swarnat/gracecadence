import type {
  Offer,
  OwnRegistrations,
  Registration,
} from "@gemeinde/contracts/registrations";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { apiTest } from "./support/api";

const { env, office, login, person, group, member, grant, invite } = apiTest();
const path = "/api/registrations";
type Client = typeof office;

const terms = {
  startsOn: "2037-07-10",
  endsOn: "2037-07-17",
  deadline: "2037-05-31",
  approval: "AUTOMATIC",
  strictOrder: false,
  minAge: null,
  maxAge: null,
};

/** A group with registration; `guest` takes a place, `staff` does not. */
async function camp(name: string, capacity: number, extra: object = {}) {
  const type = await office.add<{
    id: string;
    roles: { id: string; name: string }[];
  }>("/api/group-types", {
    name: "Typ " + name,
    purpose: "OFFER",
    roles: ["Mitarbeit", "Teilnehmer"],
  });
  const role = (wanted: string) =>
    requireFixture(type.roles.find((item) => item.name === wanted)).id;
  const { id: groupId } = await office.add("/api/groups", {
    name,
    typeId: type.id,
    state: "ACTIVE",
  });
  const guest = role("Teilnehmer");
  const { id } = await office.add<Offer>("/api/offers", {
    ...terms,
    capacity,
    ...extra,
    groupId,
    occupyingRoleIds: [guest],
  });
  return { id, name, groupId, guest, staff: role("Mitarbeit") };
}
type Camp = Awaited<ReturnType<typeof camp>>;

const child = async (parentId: string, firstName: string, extra = {}) => {
  const created = await person(
    firstName,
    firstName.toLowerCase() + "-kind@example.test",
    extra,
  );
  await office.add(`/api/people/${created.id}/relationships`, {
    kind: "PARENT",
    targetId: parentId,
  });
  return created;
};

/** Signed-in parents who may register everywhere. */
async function parents(count: number, label: string) {
  const users = await group("Eltern " + label, "USER");
  await grant(users.id, "registration.apply");
  return Promise.all(
    Array.from({ length: count }, async (_, index) => {
      const email = `${label}${index}@example.test`.toLowerCase();
      const { id } = await person(label + String(index), email);
      await member(users.id, id, requireFixture(users.roles[0]).id);
      await invite(id, email);
      return { id, session: await login(email) };
    }),
  );
}

const body = (offer: Camp, people: string[], values = {}) => ({
  id: crypto.randomUUID(),
  offerId: offer.id,
  entries: people.map((personId) => ({
    personId,
    roleId: offer.guest,
    values,
  })),
});
const submit = (by: Client, input: object) =>
  by.json<Registration[]>(path, "POST", input);
const status = async (by: Client, input: object) =>
  (await by.call(path, "POST", input)).status;
const own = async (by: Client, offer: Camp) =>
  (await by.json<OwnRegistrations>(path + "/own")).offers.find(
    ({ id }) => id === offer.id,
  );
const members = async (offer: Camp) =>
  (
    await office.json<{ personId: string }[]>(
      `/api/groups/${offer.groupId}/members`,
    )
  ).map(({ personId }) => personId);

describe("Anmeldungen", () => {
  it("vergibt den letzten Platz bei gleichzeitigen Anmeldungen genau einmal", async () => {
    const offer = await camp("Andrang", 1);
    const [first, second] = await parents(2, "Andrang");
    const families = [requireFixture(first), requireFixture(second)];
    const people = await Promise.all(
      families.map(({ id }, index) => child(id, "Andrangkind" + String(index))),
    );
    // More submissions than a serialization failure may be retried.
    const extra = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        child(requireFixture(first).id, "Zusatzkind" + String(index)),
      ),
    );
    const results = await Promise.all([
      ...families.map(({ session }, index) =>
        submit(session, body(offer, [requireFixture(people[index]).id])),
      ),
      ...extra.map(({ id }) =>
        submit(requireFixture(first).session, body(offer, [id])),
      ),
    ]);
    const states = results.flat().map(({ state }) => state);
    expect(states.filter((state) => state === "CONFIRMED")).toHaveLength(1);
    expect(states.filter((state) => state === "WAITLISTED")).toHaveLength(11);
    const confirmed = results.flat().find(({ state }) => state === "CONFIRMED");
    expect(await members(offer)).toEqual([confirmed?.person.id]);
  });

  it("hält Geschwister zusammen und wiederholt einen Vorgang nicht", async () => {
    const offer = await camp("Geschwister", 1);
    const [parent] = await parents(1, "Geschwister");
    const { id, session } = requireFixture(parent);
    const ida = await child(id, "Ida");
    const jon = await child(id, "Jon");
    const siblings = body(offer, [ida.id, jon.id]);
    const [once, again] = await Promise.all([
      submit(session, siblings),
      submit(session, siblings),
    ]);
    expect(again).toEqual(once);
    expect(once.map(({ state }) => state)).toEqual([
      "WAITLISTED",
      "WAITLISTED",
    ]);
    expect(await submit(session, body(offer, [id]))).toMatchObject([
      { state: "CONFIRMED", person: { id } },
    ]);
    expect(await members(offer)).toEqual([id]);
    expect(await own(session, offer)).toMatchObject({
      freePlaces: 0,
      open: true,
      registrations: [
        { state: "WAITLISTED", person: { firstName: "Ida" } },
        { state: "WAITLISTED", person: { firstName: "Jon" } },
        { state: "CONFIRMED", person: { id } },
      ],
    });
    expect(await status(session, body(offer, [ida.id]))).toBe(409);
  });

  it("lässt nur sich selbst und eigene Kinder zu", async () => {
    const offer = await camp("Eigene Kinder", 5, { minAge: 8 });
    const [parent, other] = await parents(2, "Familie");
    const { id, session } = requireFixture(parent);
    const lia = await child(id, "Lia", { birthDate: "2028-07-10" });
    const young = await child(id, "Max", { birthDate: "2029-07-11" });
    const foreign = await child(requireFixture(other).id, "Nele", {
      birthDate: "2028-01-01",
    });
    const { people } = await session.json<OwnRegistrations>(path + "/own");
    expect(people.map(({ firstName }) => firstName)).toEqual([
      "Familie0",
      "Lia",
      "Max",
    ]);
    expect(await status(session, body(offer, [foreign.id]))).toBe(403);
    expect(await status(session, body(offer, [requireFixture(other).id]))).toBe(
      403,
    );
    expect(await status(session, body(offer, [young.id]))).toBe(400);
    // Nobody is registered if one of the siblings is rejected.
    expect(await status(session, body(offer, [lia.id, young.id]))).toBe(400);
    expect(await members(offer)).toEqual([]);
    expect(await submit(session, body(offer, [lia.id]))).toMatchObject([
      { state: "CONFIRMED" },
    ]);
  });

  it("zeigt und erlaubt ohne Recht für die Gruppe nichts", async () => {
    const offer = await camp("Mit Recht", 5);
    const hidden = await camp("Ohne Recht", 5);
    const over = await camp("Frist vorbei", 5, { deadline: "2020-01-01" });
    const users = await group("Eingeschränkte Eltern", "USER");
    const email = "eingeschraenkt@example.test";
    const { id } = await person("Eingeschränkt", email);
    await member(users.id, id, requireFixture(users.roles[0]).id);
    await invite(id, email);
    const session = await login(email);
    for (const { groupId } of [offer, over])
      await grant(users.id, "registration.apply", "GROUP", groupId);

    const { offers } = await session.json<OwnRegistrations>(path + "/own");
    expect(offers.map(({ name }) => name)).toEqual(["Mit Recht"]);
    expect(await status(session, body(hidden, [id]))).toBe(403);
    expect(await status(session, body(over, [id]))).toBe(400);
    expect(await status(session, body(offer, [id]))).toBe(201);
  });

  it("speichert Antworten geprüft und nicht lesbar im Audit-Log", async () => {
    const offer = await camp("Mit Antworten", 5);
    const field = {
      id: crypto.randomUUID(),
      label: "Allergien",
      kind: "TEXT",
      required: true,
      level: 4,
      options: [],
      archived: false,
    };
    await office.json(`/api/offers/${offer.id}/fields`, "PUT", {
      revision: 0,
      fields: [field],
    });
    const [parent] = await parents(1, "Antwort");
    const { id, session } = requireFixture(parent);
    expect(await status(session, body(offer, [id]))).toBe(400);
    const values = { [field.id]: "Haselnuss" };
    const [saved] = await submit(session, body(offer, [id], values));
    const { id: recordId } = requireFixture(saved);
    expect(
      await env.db.registration.findUnique({ where: { id: recordId } }),
    ).toMatchObject({ values });
    const log = await env.db.auditLog.findMany({
      where: { model: "Registration", recordId },
    });
    expect(log.length).toBeGreaterThan(0);
    expect(JSON.stringify(log)).not.toContain("Haselnuss");
    // The form shows the question, but nothing about who sees the answers.
    expect((await own(session, offer))?.fields).toEqual([
      expect.not.objectContaining({ level: 4 }),
    ]);
  });

  it("wartet bei manueller Freigabe auf die Leitung", async () => {
    const offer = await camp("Manuell", 5, { approval: "MANUAL" });
    const [parent] = await parents(1, "Manuell");
    const { id, session } = requireFixture(parent);
    expect(await submit(session, body(offer, [id]))).toMatchObject([
      { state: "REQUESTED" },
    ]);
    expect(await members(offer)).toEqual([]);
  });

  it("führt Dubletten aus demselben Vorgang zusammen", async () => {
    const offer = await camp("Doppelt im Vorgang", 2);
    const [parent] = await parents(1, "Vorgang");
    const { id, session } = requireFixture(parent);
    const kept = await child(id, "Pia");
    const twin = await child(id, "Piia");
    await submit(session, body(offer, [kept.id, twin.id]));
    await office.json(`/api/people/${kept.id}/merge`, "POST", {
      sourceId: twin.id,
      takeFromSource: [],
    });
    expect(await own(session, offer)).toMatchObject({
      freePlaces: 1,
      registrations: [{ state: "CONFIRMED", person: { id: kept.id } }],
    });
  });

  it("gibt archivierten Personen keinen Platz", async () => {
    const offer = await camp("Archiviert", 1);
    const [parent] = await parents(1, "Archiv");
    const { id, session } = requireFixture(parent);
    const [placed, waiting, next] = [
      await child(id, "Archivkind"),
      await child(id, "Wartekind"),
      await child(id, "Nachrückkind", { email: "nachrueckkind@example.test" }),
    ];
    await submit(session, body(offer, [placed.id]));
    await submit(session, body(offer, [waiting.id]));
    for (const person of [placed, waiting])
      await office.json(`/api/people/${person.id}/archive`, "PATCH", {
        archived: true,
      });
    expect(await own(session, offer)).toMatchObject({ freePlaces: 1 });
    expect(await submit(session, body(offer, [next.id]))).toMatchObject([
      { state: "CONFIRMED" },
    ]);
  });

  it("belegt den Platz auch nach einer befristeten Mitgliedschaft", async () => {
    const offer = await camp("Befristet", 1);
    const [parent] = await parents(1, "Befristet");
    const { id, session } = requireFixture(parent);
    await office.add(`/api/groups/${offer.groupId}/members`, {
      personId: id,
      roleId: offer.staff,
      state: "ACTIVE",
      validFrom: "2036-02-01",
      validTo: "2036-03-01",
    });
    await submit(session, body(offer, [id]));
    expect(await own(session, offer)).toMatchObject({
      freePlaces: 0,
      registrations: [{ state: "CONFIRMED" }],
    });
  });

  it("übernimmt Anmeldungen beim Zusammenführen von Personen", async () => {
    const offer = await camp("Dublette", 1);
    const [parent] = await parents(1, "Dublette");
    const { id, session } = requireFixture(parent);
    const kept = await child(id, "Tim");
    const twin = await child(id, "Timm");
    await submit(session, body(offer, [twin.id]));
    await submit(session, body(offer, [kept.id]));
    await office.json(`/api/people/${kept.id}/merge`, "POST", {
      sourceId: twin.id,
      takeFromSource: [],
    });
    expect((await own(session, offer))?.registrations).toMatchObject([
      { state: "CONFIRMED", person: { id: kept.id } },
    ]);
    expect(await members(offer)).toEqual([kept.id]);
  });
});
