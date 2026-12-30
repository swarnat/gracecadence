import type { actor } from "@gemeinde/contracts/accounts";
import type { PersonLabel } from "@gemeinde/contracts/people";
import type { OwnRegistrations } from "@gemeinde/contracts/registrations";
import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { requireFixture } from "../../../tests/fixture";
import { apiTest } from "./support/api";
import { registrationBuilders } from "./support/registrations";

const api = apiTest();
const { env, office, login, person, group, member, grant, invite } = api;
const { camp, body, parents, submit, own } = registrationBuilders(api);

type Actor = z.infer<typeof actor>;

/** Somebody with an account and the given global rights. */
async function colleague(firstName: string, rights: [string, number?][]) {
  const email = firstName.toLowerCase() + "@example.test";
  const { id } = await person(firstName, email);
  const users = await group("Rechte " + firstName, "USER");
  await member(users.id, id, requireFixture(users.roles[0]).id);
  for (const [right, level] of rights)
    await grant(users.id, right, "GLOBAL", undefined, level);
  await invite(id, email);
  return { id, session: await login(email) };
}
const entries = (actorId: string, operation: string) =>
  env.db.auditLog.findMany({
    where: { actorId, operation },
    select: { model: true, recordId: true, after: true },
  });

describe("Zugriffe auf Personendaten", () => {
  it("liefert für Auswahlfelder nur Namen aus dem Sichtbereich", async () => {
    const { id: campusId } = await office.add("/api/admin/directory/campuses", {
      name: "Namensstandort",
    });
    const near = await person("Nah", undefined, {
      campusId,
      phone: "+49 30 1",
    });
    const far = await person("Fern");
    const { id, session } = await colleague("Namensleser", []);
    const names = () => session.json<PersonLabel[]>("/api/people/names");
    expect(await names()).toEqual([]);

    const readers = await group("Namensrechte", "USER");
    await member(readers.id, id, requireFixture(readers.roles[0]).id);
    await grant(readers.id, "person.read", "CAMPUS", campusId, 3);
    expect(await names()).toEqual([
      { id: near.id, firstName: "Nah", lastName: "Integration" },
    ]);
    const all = await office.json<PersonLabel[]>("/api/people/names");
    expect(all.map((item) => item.id)).toContain(far.id);
    await office.json(`/api/people/${near.id}/archive`, "PATCH", {
      archived: true,
    });
    expect(await names()).toEqual([]);
  });

  it("hält Exporte ohne Inhalte im Audit-Log fest", async () => {
    const { id, session } = await colleague("Exporteur", [
      ["person.read", 3],
      ["person.export", 3],
      ["registration.read", 3],
      ["access.simulate"],
    ]);
    const offer = await camp("Exportfreizeit", 3);
    const guest = await person("Exportgast");
    await office.add(`/api/offers/${offer.id}/registrations`, {
      ...body(offer, [guest.id]),
      contactId: guest.id,
    });
    const people = "/api/people/export.csv?q=Exportgast";
    const registrations = `/api/offers/${offer.id}/registrations/export.csv`;
    for (const path of [people, registrations])
      expect((await session.call(path)).status, path).toBe(200);
    const logged = await entries(id, "EXPORT");
    expect(logged).toHaveLength(2);
    expect(logged).toEqual(
      expect.arrayContaining([
        {
          model: "Person",
          recordId: "all",
          after: expect.objectContaining({ records: 1 }) as unknown,
        },
        {
          model: "Offer",
          recordId: offer.id,
          after: { records: 1, fields: [] },
        },
      ]),
    );
    // What was searched for may name somebody.
    expect(JSON.stringify(logged)).not.toContain("Exportgast");

    // The log would name the wrong person during a simulation.
    for (const path of [people, registrations])
      expect(
        (
          await session.call(path, "GET", undefined, {
            "x-simulate-person": id,
          })
        ).status,
        path,
      ).toBe(403);
    expect(await entries(id, "EXPORT")).toHaveLength(2);
  });

  it("zeigt in einer Simulation keine eigenen Daten der Person", async () => {
    const offer = await camp("Simulationsfreizeit", 3);
    const [parent] = await parents(1, "Verborgen");
    const { id, session } = requireFixture(parent);
    await submit(session, body(offer, [id]));
    expect((await own(session, offer))?.registrations).toHaveLength(1);

    const read = async <T>(path: string) => {
      const response = await office.call(path, "GET", undefined, {
        "x-simulate-person": id,
      });
      expect(response.status, path).toBe(200);
      return (await response.json()) as T;
    };
    // The rights of the person still show what they open.
    const { people, offers } = await read<OwnRegistrations>(
      "/api/registrations/own",
    );
    const shown = offers.find((item) => item.id === offer.id);
    expect(shown?.registrations).toEqual([]);
    expect(people).toEqual([]);
    expect(await read<Actor>("/api/auth/me")).toMatchObject({
      name: "Verborgen0 Integration",
      personId: "00000000-0000-0000-0000-000000000000",
    });
    const absences = `/api/people/${id}/absences`;
    expect((await session.call(absences)).status).toBe(200);
    expect(
      (
        await office.call(absences, "GET", undefined, {
          "x-simulate-person": id,
        })
      ).status,
    ).toBe(403);
  });

  it("hält eine Simulation einmal je Stunde im Verlauf der Person fest", async () => {
    const { id, session } = await colleague("Simulierer", [
      ["access.simulate"],
    ]);
    const target = await person("Simulierte");
    const simulate = async (personId: string) =>
      (
        await session.call("/api/auth/me", "GET", undefined, {
          "x-simulate-person": personId,
        })
      ).status;
    expect(
      await Promise.all(Array.from({ length: 5 }, () => simulate(target.id))),
    ).toEqual([200, 200, 200, 200, 200]);
    const entry = { model: "Person", recordId: target.id, after: null };
    expect(await entries(id, "SIMULATE")).toEqual([entry]);
    expect(
      await office.json(`/api/people/${target.id}/history`),
    ).toContainEqual(
      expect.objectContaining({ operation: "SIMULATE", actorId: id }),
    );

    await env.db.auditLog.updateMany({
      where: { actorId: id, operation: "SIMULATE" },
      data: { at: new Date(Date.now() - 3_700_000) },
    });
    expect(await simulate(target.id)).toBe(200);
    expect(await entries(id, "SIMULATE")).toEqual([entry, entry]);

    // A refused simulation shows nothing.
    const admin = await office.json<{ personId: string }>("/api/auth/me");
    expect(await simulate(admin.personId)).toBe(403);
    expect(await entries(id, "SIMULATE")).toHaveLength(2);
  });
});
