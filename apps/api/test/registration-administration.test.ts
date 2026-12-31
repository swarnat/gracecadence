import type {
  OfferGroup,
  OfferRegistrations,
  Registration,
} from "@gemeinde/contracts/registrations";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { mailText } from "./mailbox";
import { apiTest } from "./support/api";
import type { Client } from "./support/http-client";
import { path, registrationBuilders, type Camp } from "./support/registrations";

const api = apiTest();
const { env, office, login, person, group, member, grant, invite } = api;
const { camp, child, parents, body, submit, own, members } =
  registrationBuilders(api);

const list = (by: Client, offer: Camp) =>
  by.json<OfferRegistrations>(`/api/offers/${offer.id}/registrations`);
const submission = (id: string, action: "approve" | "prioritize") =>
  office.json<Registration[]>(`${path}/submissions/${id}/${action}`, "POST");

/** Somebody signed in with the given rights for the group of the offer. */
async function staff(
  label: string,
  offer: Camp,
  rights: [permission: string, level?: number][],
  bundleId?: string,
) {
  const users = await group("Leitung " + label, "USER");
  const email = label.toLowerCase() + "-leitung@example.test";
  const { id } = await person(label, email);
  await member(users.id, id, requireFixture(users.roles[0]).id);
  for (const [permission, level] of rights)
    await grant(users.id, permission, "GROUP", offer.groupId, level);
  if (bundleId)
    await office.add("/api/access/grants", {
      recipientId: users.id,
      bundleId,
      scope: "GROUP",
      scopeId: offer.groupId,
    });
  await invite(id, email);
  return login(email);
}

describe("Anmeldungen verwalten", () => {
  it("lässt archivierte Personen in Listen und Export weg", async () => {
    const offer = await camp("Archivliste", 5, { approval: "MANUAL" });
    const parent = requireFixture((await parents(1, "Archivliste"))[0]);
    const gone = await child(parent.id, "Archiviertes");
    const stays = await child(parent.id, "Bleibendes");
    const request = body(offer, [gone.id, stays.id]);
    await submit(parent.session, request);
    const archive = (archived: boolean) =>
      office.json(`/api/people/${gone.id}/archive`, "PATCH", { archived });
    const names = async () => {
      const staffList = await list(office, offer);
      const ownList = await own(parent.session, offer);
      return [staffList.registrations, ownList?.registrations ?? []].map(
        (rows) => rows.map(({ person }) => person.firstName),
      );
    };
    await archive(true);
    expect(await names()).toEqual([["Bleibendes"], ["Bleibendes"]]);
    const csv = await office.call(
      `/api/offers/${offer.id}/registrations/export.csv`,
    );
    expect(await csv.text()).not.toContain("Archiviertes");
    // Nobody decides about a registration that the list does not show.
    expect(await submission(request.id, "approve")).toMatchObject([
      { state: "CONFIRMED", person: { id: stays.id } },
    ]);

    await archive(false);
    const both = ["Archiviertes", "Bleibendes"];
    expect(await names()).toEqual([both, both]);
    expect(
      (await list(office, offer)).registrations.map(({ state }) => state),
    ).toEqual(["REQUESTED", "CONFIRMED"]);
  });

  it("wahrt bei manueller Freigabe die Kapazität und die Reihenfolge", async () => {
    const offer = await camp("Freigabe", 1, { approval: "MANUAL" });
    const parent = requireFixture((await parents(1, "Freigabe"))[0]);
    const requests = [];
    for (const name of ["Erstes", "Zweites", "Drittes"]) {
      const { id } = await child(parent.id, name);
      const request = body(offer, [id]);
      await submit(parent.session, request);
      requests.push({ personId: id, id: request.id });
    }
    const [first, second, third] = requests.map((item) => requireFixture(item));
    if (!first || !second || !third) throw new Error("Missing requests");
    expect(await submission(second.id, "approve")).toMatchObject([
      { state: "CONFIRMED" },
    ]);
    for (const { id } of [first, third])
      expect(await submission(id, "approve")).toMatchObject([
        { state: "WAITLISTED" },
      ]);
    expect(await members(offer)).toEqual([second.personId]);
    expect(
      await mailText(
        env.mailUrl,
        "freigabe0@example.test",
        "Anmeldung bestätigt: Freigabe",
      ),
    ).toContain("Zweites");

    // Whoever is accepted moves up on its own, in the order the staff set.
    expect(await submission(third.id, "prioritize")).toMatchObject([
      { state: "WAITLISTED" },
    ]);
    const { registrations } = await list(office, offer);
    expect(registrations.map(({ person }) => person.firstName)).toEqual([
      "Drittes",
      "Erstes",
      "Zweites",
    ]);
    const placed = requireFixture(
      registrations.find(({ state }) => state === "CONFIRMED"),
    );
    await office.json(`${path}/${placed.id}/cancel`, "POST");
    expect(await members(offer)).toEqual([third.personId]);
  });

  it("lehnt ab und benachrichtigt die Eltern", async () => {
    const offer = await camp("Ablehnung", 5, { approval: "MANUAL" });
    const parent = requireFixture((await parents(1, "Ablehnung"))[0]);
    const { id: personId } = await child(parent.id, "Quirin");
    const [request] = await submit(parent.session, body(offer, [personId]));
    const { id } = requireFixture(request);
    expect(
      (await parent.session.call(`${path}/${id}/reject`, "POST")).status,
    ).toBe(403);
    expect(
      await office.json<Registration>(`${path}/${id}/reject`, "POST"),
    ).toMatchObject({ state: "REJECTED" });
    expect((await own(parent.session, offer))?.registrations).toEqual([]);
    expect(
      await mailText(
        env.mailUrl,
        "ablehnung0@example.test",
        "Anmeldung nicht möglich: Ablehnung",
      ),
    ).toContain("Quirin");
  });

  it("zeigt und exportiert Antworten nur bis zur eigenen Stufe", async () => {
    const offer = await camp("Stufen", 5);
    const field = (label: string, level: number) => ({
      id: crypto.randomUUID(),
      label,
      kind: "TEXT",
      required: false,
      level,
      options: [],
      archived: false,
    });
    const food = field("Essen", 3);
    const allergy = field("Allergien", 4);
    await office.json(`/api/offers/${offer.id}/fields`, "PUT", {
      revision: 0,
      fields: [food, allergy],
    });
    const parent = requireFixture((await parents(1, "Stufen"))[0]);
    await submit(
      parent.session,
      body(offer, [parent.id], {
        [food.id]: "vegetarisch",
        [allergy.id]: "Haselnuss",
      }),
    );
    const csv = async (by: Client) => {
      const response = await by.call(
        `/api/offers/${offer.id}/registrations/export.csv`,
      );
      expect(response.headers.get("content-type")).toContain("text/csv");
      return response.text();
    };
    const reader = await staff("Leserecht", offer, [["registration.read", 3]]);
    const leader = await staff("Leiterrecht", offer, [
      ["registration.read", 4],
    ]);
    const manager = await staff("Verwaltungsrecht", offer, [
      ["registration.manage"],
    ]);
    for (const [by, visible, hidden] of [
      [reader, ["vegetarisch"], ["Haselnuss", "Allergien"]],
      [leader, ["vegetarisch", "Haselnuss"], []],
      [manager, ["Stufen0"], ["vegetarisch", "Haselnuss", "Essen"]],
    ] as const)
      for (const text of [
        JSON.stringify(await list(by, offer)),
        await csv(by),
      ]) {
        for (const value of visible) expect(text).toContain(value);
        for (const value of hidden) expect(text).not.toContain(value);
      }

    // Reading opens the offer, but changes nothing.
    const [visible, ...others] = await reader.json<OfferGroup[]>("/api/offers");
    expect(others).toEqual([]);
    expect(visible).toMatchObject({ name: "Stufen", canManage: false });
    const { registrations } = await list(reader, offer);
    const { id, submissionId } = requireFixture(registrations[0]);
    for (const url of [
      `${path}/${id}/reject`,
      `${path}/${id}/cancel`,
      `${path}/submissions/${submissionId}/approve`,
      `${path}/submissions/${submissionId}/prioritize`,
    ])
      expect((await reader.call(url, "POST")).status).toBe(403);
    for (const suffix of ["", "/export.csv"])
      expect(
        (
          await parent.session.call(
            `/api/offers/${offer.id}/registrations${suffix}`,
          )
        ).status,
      ).toBe(403);
  });

  it("zeigt der Gruppenleitung nur die Anmeldungen ihrer Gruppe", async () => {
    const own = await camp("Eigene Freizeit", 5);
    const other = await camp("Andere Freizeit", 5);
    const { id: bundleId } = await env.db.bundle.findUniqueOrThrow({
      where: { name: "Gruppenleitung" },
    });
    const [contact, secret] = [3, 4].map((level) => ({
      id: crypto.randomUUID(),
      label: `Frage ${level}`,
      kind: "TEXT",
      required: false,
      level,
      options: [],
      archived: false,
    }));
    const fields = [requireFixture(contact), requireFixture(secret)] as const;
    await office.json(`/api/offers/${own.id}/fields`, "PUT", {
      revision: 0,
      fields,
    });
    const parent = requireFixture((await parents(1, "Gruppenleitung"))[0]);
    await submit(
      parent.session,
      body(own, [parent.id], {
        [fields[0].id]: "vegetarisch",
        [fields[1].id]: "Haselnuss",
      }),
    );
    await submit(parent.session, body(other, [parent.id]));

    const leader = await staff("Gruppenleitung", own, [], bundleId);
    const seen = await list(leader, own);
    expect(seen.registrations).toMatchObject([{ person: { id: parent.id } }]);
    expect(JSON.stringify(seen)).toContain("vegetarisch");
    expect(JSON.stringify(seen)).not.toContain("Haselnuss");
    expect(await leader.json("/api/offers")).toMatchObject([
      { name: own.name, canManage: false },
    ]);
    const { status } = await leader.call(
      `/api/offers/${other.id}/registrations`,
    );
    expect(status).toBe(403);
  });
});
