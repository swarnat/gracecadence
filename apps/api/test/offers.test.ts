import type {
  Offer,
  OfferField,
  OfferFields,
  OfferGroup,
} from "@gemeinde/contracts/registrations";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { apiTest } from "./support/api";

const { env, office, login, person, group, member, grant, invite } = apiTest();
const path = "/api/offers";

type OfferType = { id: string; roles: { id: string; name: string }[] };
const terms = {
  startsOn: "2027-07-10",
  endsOn: "2027-07-17",
  deadline: "2027-05-31",
  capacity: 30,
  approval: "AUTOMATIC",
  strictOrder: false,
  minAge: 8,
  maxAge: 12,
  description: "",
};

async function offerType(name: string) {
  const type = await office.add<OfferType>("/api/group-types", {
    name,
    purpose: "OFFER",
    roles: ["Mitarbeit", "Teilnehmer"],
  });
  const role = (wanted: string) =>
    requireFixture(type.roles.find((item) => item.name === wanted)).id;
  return {
    id: type.id,
    staff: role("Mitarbeit"),
    participant: role("Teilnehmer"),
  };
}
const offerGroup = (name: string, typeId: string) =>
  office.add("/api/groups", { name, typeId, state: "ACTIVE" });

describe("Anmeldeangebote", () => {
  it("bringt den Gruppentyp Freizeit mit", async () => {
    const types =
      await office.json<
        { name: string; purpose: string; roles: { name: string }[] }[]
      >("/api/group-types");
    expect(types.find(({ name }) => name === "Freizeit")).toMatchObject({
      purpose: "OFFER",
      roles: [{ name: "Mitarbeit" }, { name: "Teilnehmer" }],
    });
  });

  it("speichert die Kinderfreizeit mit 30 Plätzen und Frist und ändert sie", async () => {
    const type = await offerType("Kinderfreizeit");
    const camp = await offerGroup("Kinderfreizeit 2027", type.id);
    const input = { ...terms, occupyingRoleIds: [type.participant] };
    const created = await office.add<Offer>(path, {
      ...input,
      groupId: camp.id,
    });
    const unpublished = { id: created.id, published: false, attended: null };
    expect(created).toEqual({ ...input, ...unpublished, revision: 0 });

    const change = {
      ...input,
      capacity: 25,
      strictOrder: true,
      occupyingRoleIds: [type.staff],
    };
    const changed = await office.json<Offer>(`${path}/${created.id}`, "PATCH", {
      ...change,
      revision: 0,
    });
    expect(changed).toEqual({ ...change, ...unpublished, revision: 1 });
    // A role that was cleared can take a place again.
    const both = await office.json<Offer>(`${path}/${created.id}`, "PATCH", {
      ...change,
      occupyingRoleIds: [type.staff, type.participant],
      revision: 1,
    });
    expect(new Set(both.occupyingRoleIds)).toEqual(
      new Set([type.staff, type.participant]),
    );

    const listed = await office.json<OfferGroup[]>(path);
    expect(listed.find(({ id }) => id === camp.id)).toMatchObject({
      name: "Kinderfreizeit 2027",
      type: { id: type.id, name: "Kinderfreizeit" },
      roles: [{ name: "Mitarbeit" }, { name: "Teilnehmer" }],
      offer: { capacity: 25, deadline: "2027-05-31", revision: 2 },
    });

    const outdated = await office.call(`${path}/${created.id}`, "PATCH", {
      ...change,
      revision: 0,
    });
    expect(outdated.status).toBe(409);
    const second = await office.call(path, "POST", {
      ...input,
      groupId: camp.id,
    });
    expect(second.status).toBe(409);
    expect(
      await env.db.auditLog.count({
        where: { model: "Offer", recordId: created.id },
      }),
    ).toBeGreaterThanOrEqual(3);
  });

  it("legt bei gleichzeitigen Aufrufen nur ein Angebot je Gruppe an", async () => {
    const type = await offerType("Freizeit parallel");
    const camp = await offerGroup("Zeltlager", type.id);
    const body = {
      ...terms,
      occupyingRoleIds: [type.participant],
      groupId: camp.id,
    };
    const statuses = await Promise.all(
      [1, 2].map(async () => (await office.call(path, "POST", body)).status),
    );
    expect(statuses.sort()).toEqual([201, 409]);
  });

  it("lehnt Teams, fremde Rollen und einen Wechsel des Gruppentyps ab", async () => {
    const type = await offerType("Kurs");
    const other = await offerType("Seminar");
    const team = await group("Team ohne Anmeldung");
    const course = await offerGroup("Glaubenskurs", type.id);
    const attempt = async (groupId: string, roleId: string) =>
      (
        await office.call(path, "POST", {
          ...terms,
          groupId,
          occupyingRoleIds: [roleId],
        })
      ).status;
    expect(await attempt(team.id, requireFixture(team.roles[0]).id)).toBe(400);
    expect(await attempt(course.id, other.participant)).toBe(400);
    expect(await attempt(course.id, type.participant)).toBe(201);
    const moved = await office.call("/api/groups/" + course.id, "PATCH", {
      name: "Glaubenskurs",
      typeId: other.id,
      state: "ACTIVE",
    });
    expect(moved.status).toBe(400);
  });

  it("beschränkt die Verwaltung auf Gruppen im Geltungsbereich", async () => {
    const type = await offerType("Freizeit mit Leitung");
    const own = await offerGroup("Jugendfreizeit", type.id);
    const foreign = await offerGroup("Seniorenfreizeit", type.id);
    const email = "freizeitleitung@example.test";
    const leader = await person("Freizeitleitung", email);
    const users = await group("Freizeitleitungen", "USER");
    await member(users.id, leader.id, requireFixture(users.roles[0]).id);
    await invite(leader.id, email);
    const session = await login(email);
    const create = async (groupId: string) =>
      (
        await session.call(path, "POST", {
          ...terms,
          groupId,
          occupyingRoleIds: [type.participant],
        })
      ).status;

    expect(await session.json(path)).toEqual([]);
    expect(await create(own.id)).toBe(403);
    await grant(users.id, "registration.manage", "GROUP", own.id);
    expect(await create(foreign.id)).toBe(403);
    expect(await create(own.id)).toBe(201);
    const visible = await session.json<OfferGroup[]>(path);
    expect(visible.map(({ name }) => name)).toEqual(["Jugendfreizeit"]);

    // A filter narrows the list and never widens the scope.
    const filtered = (id: string) =>
      session.json<OfferGroup[]>(`${path}?groupId=${id}`);
    expect((await filtered(own.id)).map(({ id }) => id)).toEqual([own.id]);
    expect(await filtered(foreign.id)).toEqual([]);
    await grant(users.id, "group.read", "GROUP", own.id);
    const groups = (id: string) =>
      session.json<{ id: string }[]>("/api/groups?id=" + id);
    expect((await groups(own.id)).map(({ id }) => id)).toEqual([own.id]);
    expect(await groups(foreign.id)).toEqual([]);
  });

  it("speichert Formularfelder mit Reihenfolge und Sicherheitsstufe", async () => {
    const type = await offerType("Freizeit mit Formular");
    const offerFor = async (name: string) => {
      const { id: groupId } = await offerGroup(name, type.id);
      const { id } = await office.add<Offer>(path, {
        ...terms,
        groupId,
        occupyingRoleIds: [type.participant],
      });
      return { groupId, fields: `${path}/${id}/fields` };
    };
    const camp = await offerFor("Freizeit mit Essen");
    const other = await offerFor("Freizeit ohne Essen");
    const food: OfferField = {
      id: crypto.randomUUID(),
      label: "Essen",
      kind: "CHOICE",
      required: true,
      level: 3,
      options: ["normal", "vegetarisch"],
      archived: false,
      defaultValue: "normal",
    };
    const allergies: OfferField = {
      ...food,
      id: crypto.randomUUID(),
      label: "Allergien",
      kind: "NOTE",
      required: false,
      level: 5,
      options: [],
      defaultValue: undefined,
    };
    const put = (revision: number, fields: OfferField[]) =>
      office.json<OfferFields>(camp.fields, "PUT", { revision, fields });
    expect(await put(0, [allergies, food])).toEqual({
      revision: 1,
      fields: [allergies, food],
    });
    const prefilled = { ...allergies, defaultValue: "keine" };
    expect((await put(1, [food, prefilled])).fields).toEqual([food, prefilled]);
    // Leaving out the default value below removes it.
    const hidden = {
      revision: 3,
      fields: [allergies, { ...food, archived: true }],
    };
    expect(await put(2, [allergies])).toEqual(hidden);
    expect(await office.json(camp.fields)).toEqual(hidden);

    const status = async (
      url: string,
      revision: number,
      fields: OfferField[],
    ) => (await office.call(url, "PUT", { revision, fields })).status;
    expect(await status(camp.fields, 2, [food])).toBe(409);
    // A field of another offer is neither moved nor changed.
    expect(await status(other.fields, 0, [{ ...food, label: "Neu" }])).toBe(
      409,
    );
    expect(await office.json(other.fields)).toEqual({
      revision: 0,
      fields: [],
    });
    expect(await office.json(camp.fields)).toEqual(hidden);

    const email = "formularleitung@example.test";
    const leader = await person("Formularleitung", email);
    const users = await group("Formularleitungen", "USER");
    await member(users.id, leader.id, requireFixture(users.roles[0]).id);
    await invite(leader.id, email);
    const session = await login(email);
    expect((await session.call(camp.fields)).status).toBe(403);
    await grant(users.id, "registration.manage", "GROUP", camp.groupId);
    expect(await session.json(camp.fields)).toEqual(hidden);
    expect((await session.call(other.fields)).status).toBe(403);
    const lowered = await session.call(camp.fields, "PUT", {
      revision: 3,
      fields: [{ ...allergies, level: 4 }],
    });
    expect(lowered.status).toBe(403);
  });

  it("legt am eigenen Standort das erste Angebot eines unbenutzten Gruppentyps an", async () => {
    const type = await offerType("Unbenutzter Typ");
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Standort mit Freizeiten",
    });
    const email = "standortfreizeit@example.test";
    const leader = await person("Standortfreizeit", email);
    const users = await group("Standortfreizeiten", "USER");
    await member(users.id, leader.id, requireFixture(users.roles[0]).id);
    await invite(leader.id, email);
    const session = await login(email);
    expect((await session.call(path + "/types")).status).toBe(403);
    for (const permission of ["registration.manage", "group.edit"])
      await grant(users.id, permission, "CAMPUS", campus.id);

    const types = await session.json<OfferType[]>(path + "/types");
    expect(types.map(({ id }) => id)).toContain(type.id);
    const camp = await session.add("/api/groups", {
      name: "Erste Freizeit",
      typeId: type.id,
      campusId: campus.id,
      state: "ACTIVE",
    });
    await session.add(path, {
      ...terms,
      groupId: camp.id,
      occupyingRoleIds: [type.participant],
    });
  });
});
