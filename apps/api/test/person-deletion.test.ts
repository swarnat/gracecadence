import type { OfferRegistrations } from "@gemeinde/contracts/registrations";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { futureEnd, futureStart, today } from "./support/dates";
import { apiTest } from "./support/api";
import { path, registrationBuilders } from "./support/registrations";

const api = apiTest();
const { env, office, client, login, person, group, member, grant, invite } =
  api;
const { camp, child, body, members } = registrationBuilders(api);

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

/** Two services at an event with a task in its agenda. */
async function services(owner: string, other: string) {
  const { id: campusId } = await office.add("/api/admin/directory/campuses", {
    name: "Löschstandort",
  });
  const eventGroup = await office.add("/api/event-groups", {
    name: "Löschgruppe",
    campusId,
  });
  const venue = await office.add("/api/venues", {
    name: "Löschsaal",
    room: "Saal",
    campusId,
  });
  const team = await group("Löschteam", "TEAM", { campusId });
  const category = await office.add("/api/service-categories", {
    name: "Löschdienste",
  });
  const service = await office.add("/api/services", {
    name: "Ton Löschen",
    teamId: team.id,
    categoryId: category.id,
  });
  const event = await office.add("/api/events", {
    title: "Löschgottesdienst",
    venueId: venue.id,
    startsAt: futureStart,
    endsAt: futureEnd,
    eventGroupId: eventGroup.id,
  });
  await office.json(`/api/events/${event.id}/demand`, "PATCH", {
    serviceId: service.id,
    count: 2,
  });
  const positions = await env.db.position.findMany({
    where: { eventId: event.id },
    orderBy: { number: "asc" },
  });
  const [first, second] = positions.map(({ id }) => id);
  if (!first || !second) throw new Error("Missing positions");
  const attempt = (positionId: string, personId: string) =>
    env.db.assignmentAttempt.create({
      data: {
        positionId,
        personId,
        state: "ACCEPTED",
        digest: randomUUID(),
        expiresAt: new Date(futureStart),
        reminderAt: new Date(futureStart),
      },
    });
  await env.db.position.updateMany({
    where: { id: { in: [first, second] } },
    data: { state: "SWAP_PENDING" },
  });
  const swap = (sourceAttemptId: string, positionId: string, by: string) => ({
    sourceAttemptId,
    positionId,
    offeredById: by,
    needsApproval: true,
    expiresAt: new Date(futureStart),
  });
  // One swap offers the service, the other one waits for approval.
  const own = await attempt(first, owner);
  await env.db.swapRequest.create({ data: swap(own.id, first, owner) });
  const theirs = await attempt(second, other);
  const taken = await env.db.swapRequest.create({
    data: {
      ...swap(theirs.id, second, other),
      status: "AWAITING_APPROVAL",
      replacementId: owner,
      proposedPersonId: owner,
    },
  });
  await env.db.swapOffer.create({
    data: { swapId: taken.id, personId: owner, digest: randomUUID() },
  });
  const agenda = await env.db.eventAgenda.create({
    data: {
      eventId: event.id,
      revision: 1,
      items: [
        {
          id: randomUUID(),
          title: "Begrüßung",
          duration: 5,
          notes: "",
          tasks: [{ title: "Ansage", personId: owner }],
          song: null,
        },
      ],
    },
  });
  await env.db.servicePreference.create({
    data: { personId: owner, serviceId: service.id, monthlyLimit: 1 },
  });
  const resource = await office.add("/api/resources", {
    name: "Löschbeamer",
    kind: "EQUIPMENT",
    mode: "DIRECT",
    campusId,
    venueId: null,
    approvalGroupId: null,
  });
  const booking = await env.db.booking.create({
    data: {
      resourceId: resource.id,
      startsAt: new Date(futureStart),
      endsAt: new Date(futureEnd),
      status: "REQUESTED",
      purpose: "Geburtstagsfeier",
      requestedById: owner,
      decidedById: owner,
    },
  });
  const bookedFor = await env.db.booking.create({
    data: {
      resourceId: resource.id,
      startsAt: new Date(futureStart),
      endsAt: new Date(futureEnd),
      status: "REQUESTED",
      purpose: "Geburtstagsfeier",
      contactId: owner,
    },
  });
  return {
    first,
    second,
    swapId: taken.id,
    agendaId: agenda.id,
    booking,
    bookedFor,
  };
}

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
    const planned = await services(vera.id, helper.id);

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
      "Geburtstagsfeier",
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
    await env.db.person.update({
      where: { id: known.id },
      data: { statusId },
    });
    const team = await group("Kürzteam", "TEAM");
    await member(team.id, known.id, requireFixture(team.roles[0]).id);
    await office.add(`/api/offers/${offer.id}/registrations`, {
      ...body(offer, [known.id]),
      contactId: known.id,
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
