import type { OfferRegistrations } from "@gemeinde/contracts/registrations";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { today } from "./support/dates";
import { apiTest } from "./support/api";
import { serviceTraces } from "./support/person-traces";
import { path, registrationBuilders } from "./support/registrations";

const api = apiTest();
const { env, office, client, login, person, group, member, grant, invite } =
  api;
const { camp, child, body, members } = registrationBuilders(api);
const services = serviceTraces(api);

/** Tables with a row that contains the text in any column. */
async function tablesWith(text: string) {
  const tables = await env.db.$queryRaw<{ name: string }[]>`
    SELECT table_name::text AS name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`;
  const found: string[] = [];
  for (const { name } of tables) {
    const rows = await env.db.$queryRawUnsafe<unknown[]>(
      `SELECT 1 FROM "${name}" t WHERE t::text LIKE $1 LIMIT 1`,
      `%${text}%`,
    );
    if (rows.length) found.push(name);
  }
  return found.sort();
}
const remove = (id: string) => office.call("/api/people/" + id, "DELETE");
const archive = (id: string) =>
  office.json(`/api/people/${id}/archive`, "PATCH", { archived: true });

describe("Personendaten endgültig löschen", () => {
  it("entfernt eine Person mit allen Spuren aus der Datenbank", async () => {
    const email = "vergissmich@example.test";
    const vera = await person("Vergissmich", email, {
      phone: "+49 30 7654321",
      address: "Löschweg 77",
    });
    const twin = await person("Vergissmich", "vergissmich-alt@example.test");
    await office.json(`/api/people/${vera.id}/merge`, "POST", {
      sourceId: twin.id,
      takeFromSource: [],
    });
    const users = await group("Löschrechte", "TEAM");
    await member(users.id, vera.id, requireFixture(users.roles[0]).id);
    await invite(vera.id, email);
    const session = await login(email);
    await client().call("/api/auth/reset-request", "POST", { email });
    const account = await env.db.userAccount.findUniqueOrThrow({
      where: { personId: vera.id },
    });
    await env.db.savedView.create({
      data: {
        accountId: account.id,
        name: "Meine Ansicht",
        filters: {},
        columns: [],
      },
    });
    await env.db.calendarFeedToken.create({
      data: {
        accountId: account.id,
        personId: vera.id,
        digest: randomUUID(),
      },
    });
    await env.db.recoveryCode.create({
      data: { personId: vera.id, digest: randomUUID() },
    });
    await session.add(`/api/people/${vera.id}/absences`, {
      from: today,
      through: today,
      reason: "Krankenhaus",
    });

    const kid = await child(vera.id, "Bleibkind");
    const offer = await camp("Löschfreizeit", 5);
    const registrar = await office.call(
      `/api/offers/${offer.id}/registrations`,
      "POST",
      { ...body(offer, [vera.id, kid.id]), contactId: vera.id },
    );
    expect(registrar.status).toBe(201);
    // Somebody who cancelled does not take over the submission.
    const absent = await child(vera.id, "Abgemeldet");
    const { bundleId, roleId } = await env.db.registration.findFirstOrThrow({
      where: { personId: kid.id },
    });
    await env.db.registration.create({
      data: {
        id: "00000000-0000-4000-8000-000000000000",
        bundleId,
        roleId,
        personId: absent.id,
        state: "CANCELLED",
        values: {},
      },
    });
    const helper = await person("Tauschhilfe");
    const planned = await services(vera.id, helper.id, "Lösch");

    // Nobody deletes a person by mistake: archiving comes first.
    expect((await remove(vera.id)).status).toBe(409);
    await archive(vera.id);
    expect(await office.json("/api/people/" + vera.id)).toMatchObject({
      canDelete: true,
    });
    expect((await remove(vera.id)).status).toBe(200);
    expect((await remove(vera.id)).status).toBe(404);

    const traces = [
      "ergissmich",
      "7654321",
      "Löschweg 77",
      "Krankenhaus",
      "Löschfeier",
    ];
    for (const text of traces) expect(await tablesWith(text)).toEqual([]);
    // Only the log names the random id, without any contents.
    expect(await tablesWith(account.id)).toEqual(["AuditLog"]);
    for (const { id } of [vera, twin]) {
      for (const table of await tablesWith(id))
        expect(["AuditLog", "OutboundMail"]).toContain(table);
      expect(
        await env.db.auditLog.findMany({
          where: { recordId: id },
          select: { operation: true, before: true, after: true },
          orderBy: { at: "desc" },
          take: 1,
        }),
      ).toEqual([{ operation: "DELETE", before: null, after: null }]);
    }

    expect(await members(offer)).toEqual([kid.id]);
    const { registrations } = await office.json<OfferRegistrations>(
      `/api/offers/${offer.id}/registrations`,
    );
    expect(
      registrations.map((item) => [item.person.id, item.submittedBy.id]).sort(),
    ).toEqual(
      [
        [kid.id, kid.id],
        [absent.id, kid.id],
      ].sort(),
    );
    const states = await env.db.position.findMany({
      where: { id: { in: [planned.first, planned.second] } },
      orderBy: { number: "asc" },
    });
    expect(states.map(({ state }) => state)).toEqual(["OPEN", "ACCEPTED"]);
    expect(
      await env.db.swapRequest.findUnique({ where: { id: planned.swapId } }),
    ).toMatchObject({ status: "CANCELED", replacementId: null });
    expect(
      await env.db.booking.findUnique({ where: { id: planned.booking.id } }),
    ).toMatchObject({ requestedById: null, decidedById: null });
    expect(
      await env.db.booking.findUnique({ where: { id: planned.bookedFor.id } }),
    ).toMatchObject({ contactId: null, purpose: null });
    // The group keeps the post, but not who wrote it.
    expect(
      await env.db.post.findUnique({ where: { id: planned.post.id } }),
    ).toMatchObject({ title: "Löschbeitrag", authorId: null });
    expect(
      await env.db.eventAgenda.findUnique({ where: { id: planned.agendaId } }),
    ).toMatchObject({
      items: [{ tasks: [{ title: "Ansage", personId: null }] }],
    });
  });

  it("verlangt das Recht zum Löschen", async () => {
    const users = await group("Archivrechte", "USER");
    const email = "archivar@example.test";
    const { id } = await person("Archivar", email);
    await member(users.id, id, requireFixture(users.roles[0]).id);
    await grant(users.id, "person.read");
    await grant(users.id, "person.archive");
    await invite(id, email);
    const session = await login(email);
    const target = await person("Bleibt");
    await archive(target.id);
    const route = "/api/people/" + target.id;
    expect((await session.call(route, "DELETE")).status).toBe(403);
    expect(await session.json(route)).toMatchObject({ canDelete: false });

    await grant(users.id, "person.delete");
    // Members of user groups stay with the access managers.
    const colleague = await person("Kollege");
    await member(users.id, colleague.id, requireFixture(users.roles[0]).id);
    await archive(colleague.id);
    const hidden = "/api/people/" + colleague.id;
    expect((await session.call(hidden, "DELETE")).status).toBe(403);
    expect((await session.call(route, "DELETE")).status).toBe(200);
    expect((await office.call(hidden, "DELETE")).status).toBe(200);
  });

  it("löscht eine Anmeldung mit ihren Antworten und vergibt den Platz neu", async () => {
    const offer = await camp("Antwortfreizeit", 1);
    const question = randomUUID();
    await office.json(`/api/offers/${offer.id}/fields`, "PUT", {
      revision: 0,
      fields: [
        {
          id: question,
          label: "Allergien",
          kind: "TEXT",
          required: false,
          level: 4,
          options: [],
          archived: false,
        },
      ],
    });
    const [first, second] = [
      await person("Erstling"),
      await person("Zweitling"),
    ];
    for (const { id } of [first, second])
      await office.add(`/api/offers/${offer.id}/registrations`, {
        ...body(offer, [id], { [question]: "Haselnussallergie" }),
        contactId: id,
      });
    const list = async () =>
      (
        await office.json<OfferRegistrations>(
          `/api/offers/${offer.id}/registrations`,
        )
      ).registrations;
    const before = await list();
    const taken = requireFixture(
      before.find((item) => item.person.id === first.id),
    );
    expect(taken.state).toBe("CONFIRMED");
    const route = `${path}/${taken.id}`;
    expect((await client().call(route, "DELETE")).status).toBe(401);
    expect((await office.call(route, "DELETE")).status).toBe(200);
    expect((await office.call(route, "DELETE")).status).toBe(404);
    expect(await list()).toMatchObject([
      { person: { id: second.id }, state: "CONFIRMED" },
    ]);
    expect(await members(offer)).toEqual([second.id]);
    expect(
      await env.db.registrationBundle.count({ where: { offerId: offer.id } }),
    ).toBe(1);

    const rest = requireFixture((await list())[0]);
    await office.json(`${path}/${rest.id}/cancel`, "POST");
    expect((await office.call(`${path}/${rest.id}`, "DELETE")).status).toBe(
      200,
    );
    expect(await tablesWith("Haselnussallergie")).toEqual([]);
    expect(await office.json("/api/people/" + second.id)).toMatchObject({
      firstName: "Zweitling",
    });
  });

  it("kürzt Gäste nach ihrer letzten Anmeldung, aber sonst niemanden", async () => {
    const offer = await camp("Kürzfreizeit", 5);
    const answers = {
      birthDate: "2015-03-02",
      roleId: offer.guest,
      values: {},
    };
    const add = (lastName: string, children: string[]) =>
      office.json(`/api/offers/${offer.id}/registrations/guests`, "POST", {
        id: randomUUID(),
        contact: {
          firstName: "Anna",
          lastName,
          email: "anna.kurz@example.test",
          phone: "+49 30 998877",
        },
        entries: children.map((firstName) => ({
          person: { firstName, lastName },
          child: true,
          ...answers,
        })),
      });
    await add("Kürzling", ["Kai", "Kira"]);
    // Also a guest whom a team knows apart from the offer.
    const known = await person("Stammgast");
    const { id: statusId } = await env.db.personStatus.findUniqueOrThrow({
      where: { name: "Gast" },
    });
    // And one whom somebody is still to call.
    const waiting = await person("Rueckrufgast");
    await office.add("/api/follow-ups", {
      personId: waiting.id,
      responsibleId: null,
      title: "Zurückrufen",
      dueOn: "2099-05-04",
      note: "",
    });
    await env.db.person.updateMany({
      where: { id: { in: [known.id, waiting.id] } },
      data: { statusId },
    });
    const team = await group("Kürzteam", "TEAM");
    await member(team.id, known.id, requireFixture(team.roles[0]).id);
    for (const { id } of [known, waiting])
      await office.add(`/api/offers/${offer.id}/registrations`, {
        ...body(offer, [id]),
        contactId: id,
      });
    const { registrations } = await office.json<OfferRegistrations>(
      `/api/offers/${offer.id}/registrations`,
    );
    // Duplicates of the contact, merged in two steps.
    const twins = [];
    for (const street of ["Kürzweg 1", "Kürzweg 2"]) {
      const twin = await person("Zwilling", undefined, { address: street });
      twins.push(twin.id);
    }
    const [older = "", newer = ""] = twins;
    const merge = (id: string, sourceId: string) =>
      office.json(`/api/people/${id}/merge`, "POST", {
        sourceId,
        takeFromSource: [],
      });
    const { id: contactId } = await env.db.person.findFirstOrThrow({
      where: { firstName: "Anna", lastName: "Kürzling" },
    });
    await merge(newer, older);
    await merge(contactId, newer);
    const drop = async (firstName: string) => {
      const { id, person } = requireFixture(
        registrations.find((item) => item.person.firstName === firstName),
      );
      expect((await office.call(`${path}/${id}`, "DELETE")).status).toBe(200);
      return env.db.person.findUniqueOrThrow({ where: { id: person.id } });
    };
    const empty = {
      email: null,
      phone: null,
      address: null,
      birthDate: null,
      leaderNote: null,
      officeNote: null,
    };

    expect(await drop("Rueckrufgast")).toMatchObject({
      lastName: "Integration",
      email: "rueckrufgast@example.test",
    });
    expect(await drop("Kai")).toMatchObject({ ...empty, lastName: "K." });
    // The contact stays reachable while the other child is registered.
    const contact = await env.db.person.findFirstOrThrow({
      where: { firstName: "Anna", lastName: "Kürzling" },
    });
    expect(contact.phone).toBe("+49 30 998877");
    expect(await drop("Kira")).toMatchObject({ ...empty, lastName: "K." });
    expect(
      await env.db.person.findUniqueOrThrow({ where: { id: contact.id } }),
    ).toMatchObject({ ...empty, firstName: "Anna", lastName: "K." });
    for (const text of [
      "Kürzling",
      "anna.kurz",
      "998877",
      "2015-03-02",
      "Kürzweg",
    ])
      expect(await tablesWith(text), text).toEqual([]);
    expect(
      await env.db.membership.count({
        where: { groupId: offer.groupId, person: { lastName: "K." } },
      }),
    ).toBe(2);

    const before = await env.db.person.findUniqueOrThrow({
      where: { id: known.id },
    });
    expect(await drop("Stammgast")).toEqual(before);
  });
});
