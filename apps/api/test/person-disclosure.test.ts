import {
  personData,
  type Disclosure,
  type PersonData,
} from "@gemeinde/contracts/disclosure";
import { keysOf } from "@gemeinde/foundation";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { apiTest } from "./support/api";
import { today } from "./support/dates";
import { serviceTraces } from "./support/person-traces";
import { registrationBuilders } from "./support/registrations";

const api = apiTest();
const { env, office, login, person, group, member, grant, invite } = api;
const { camp, child, body } = registrationBuilders(api);
const services = serviceTraces(api);

const disclose = (id: string) =>
  office.json<Disclosure>(`/api/people/${id}/disclosure`, "POST");

/** Where the disclosure shows the records of each model about a person. */
const sectionOf: Partial<Record<Prisma.ModelName, keyof PersonData>> = {
  Relationship: "relationships",
  UserAccount: "accounts",
  Session: "sessions",
  AccountToken: "accountLinks",
  RecoveryCode: "accounts",
  CalendarFeedToken: "calendarFeeds",
  SavedView: "savedViews",
  Membership: "memberships",
  AssignmentAttempt: "services",
  SwapRequest: "swaps",
  SwapOffer: "swaps",
  Absence: "absences",
  ServicePreference: "preferences",
  Registration: "registrations",
  RegistrationBundle: "submissions",
  Booking: "bookings",
  Post: "posts",
  WikiVersion: "wikiVersions",
  FollowUp: "followUps",
  Routine: "routines",
  RoutineRun: "routines",
  NewsletterSubscription: "newsletters",
  SentMessage: "messages",
  SentMessageRecipient: "messages",
  ContactRoute: "followUpRules",
  GroupContact: "groupContacts",
  Notification: "notifications",
  NotificationPreference: "notificationSettings",
  PushSubscription: "pushDevices",
};

describe("Datenauskunft", () => {
  it("kennt jede Tabelle, die auf eine Person oder ein Konto verweist", () => {
    const models = Prisma.dmmf.datamodel.models
      .filter(({ fields }) =>
        fields.some(
          ({ type, relationFromFields }) =>
            (type === "Person" || type === "UserAccount") &&
            relationFromFields?.length,
        ),
      )
      .map(({ name }) => name)
      .filter((name) => name !== "Person");
    expect(Object.keys(sectionOf).sort()).toEqual(models.sort());
  });

  it("enthält alle gespeicherten Daten, aber keine Geheimnisse", async () => {
    const email = "auskunft@example.test";
    const vera = await person("Auskunft", email, {
      phone: "+49 30 555",
      officeNote: "Vertrauliche Notiz",
    });
    await office.json("/api/people/" + vera.id, "PATCH", {
      phone: "+49 30 666",
    });
    const twin = await person("Zwilling", "auskunft-alt@example.test");
    await office.json(`/api/people/${vera.id}/merge`, "POST", {
      sourceId: twin.id,
      takeFromSource: [],
    });
    const team = await group("Auskunftskreis", "TEAM");
    await member(team.id, vera.id, requireFixture(team.roles[0]).id);
    await invite(vera.id, email);
    const session = await login(email);
    const account = await env.db.userAccount.findUniqueOrThrow({
      where: { personId: vera.id },
    });
    await env.db.savedView.create({
      data: {
        accountId: account.id,
        name: "Meine Ansicht",
        filters: { q: "Mustermann" },
        columns: [],
      },
    });
    const secret = randomUUID();
    await env.db.calendarFeedToken.create({
      data: { accountId: account.id, personId: vera.id, digest: secret },
    });
    await env.db.recoveryCode.create({
      data: { personId: vera.id, digest: secret + "-code" },
    });
    await session.add(`/api/people/${vera.id}/absences`, {
      from: today,
      through: today,
      reason: "Pilgerreise",
    });
    const kid = await child(vera.id, "Auskunftskind");
    const offer = await camp("Auskunftsfreizeit", 5);
    const question = randomUUID();
    await office.json(`/api/offers/${offer.id}/fields`, "PUT", {
      revision: 0,
      fields: [
        {
          id: question,
          label: "Allergien",
          kind: "TEXT",
          required: false,
          level: 5,
          options: [],
          archived: false,
        },
      ],
    });
    await office.add(`/api/offers/${offer.id}/registrations`, {
      ...body(offer, [vera.id, kid.id], { [question]: "Haselnuss" }),
      contactId: vera.id,
    });
    await env.db.groupContact.create({
      data: { groupId: team.id, personId: vera.id, nameVisible: true },
    });
    const helper = await person("Auskunftshilfe");
    const { swapId } = await services(vera.id, helper.id, "Auskunfts");
    // The duplicate was asked for the same swap and answered.
    await env.db.swapOffer.create({
      data: {
        swapId,
        personId: twin.id,
        digest: randomUUID(),
        answer: "DECLINED",
      },
    });

    const { data, person: subject } = await disclose(vera.id);
    expect(subject.id).toBe(vera.id);
    // Every kind of record appears, also those of modules added later.
    for (const section of keysOf(personData.shape))
      expect(data[section], section).not.toEqual([]);
    expect(data).toMatchObject({
      profiles: [
        { firstName: "Auskunft", officeNote: "Vertrauliche Notiz" },
        { firstName: "Zwilling", email: "auskunft-alt@example.test" },
      ],
      relationships: [{ person: "Auskunftskind Integration", kind: "CHILD" }],
      accounts: [{ email, secondFactor: false, recoveryCodes: 1 }],
      savedViews: [{ name: "Meine Ansicht", search: "Mustermann" }],
      services: [{ event: "Auskunftsgottesdienst", state: "ACCEPTED" }],
      agendaTasks: [{ item: "Begrüßung", task: "Ansage" }],
      absences: [{ reason: "Pilgerreise" }],
      registrations: [
        { answers: [{ label: "Allergien", value: "Haselnuss" }] },
      ],
    });
    expect(data.memberships.map((item) => item.group)).toContain(
      "Auskunftskreis",
    );
    expect(
      data.swaps.map(({ part, answer }) => part + (answer ?? "")).sort(),
    ).toEqual(["ASKED", "ASKEDDECLINED", "OFFERED", "PROPOSED", "REPLACEMENT"]);
    expect(data.bookings.flatMap(({ parts }) => parts).sort()).toEqual([
      "CONTACT",
      "DECIDED",
      "REQUESTED",
    ]);
    expect(data.submissions[0]?.people.sort()).toEqual([
      "Auskunft Integration",
      "Auskunftskind Integration",
    ]);
    expect(data.changes).toContainEqual(
      expect.objectContaining({
        field: "phone",
        before: "+49 30 555",
        after: "+49 30 666",
      }),
    );
    const text = JSON.stringify(data);
    expect(text).not.toContain(secret);
    expect(text).not.toContain(account.passwordHash);
  });

  it("verlangt das Recht und hält jede Auskunft im Verlauf fest", async () => {
    const target = await person("Auskunftsziel");
    const users = await group("Auskunftsrechte", "USER");
    const email = "auskunftsbuero@example.test";
    const { id } = await person("Auskunftsbüro", email);
    await member(users.id, id, requireFixture(users.roles[0]).id);
    await grant(users.id, "person.read");
    await invite(id, email);
    const session = await login(email);
    const route = "/api/people/" + target.id;
    const ask = async (path: string) =>
      (await session.call(path + "/disclosure", "POST")).status;
    const entries = () =>
      env.db.auditLog.findMany({
        where: { recordId: target.id, operation: "DISCLOSE" },
        select: { actorId: true, before: true, after: true },
      });

    expect(await ask(route)).toBe(403);
    expect(await session.json(route)).toMatchObject({ canDisclose: false });
    expect(await entries()).toEqual([]);

    await grant(users.id, "person.disclose");
    expect(await session.json(route)).toMatchObject({ canDisclose: true });
    expect(await ask(route)).toBe(201);
    expect(await entries()).toEqual([
      { actorId: id, before: null, after: null },
    ]);
    expect(await office.json(route + "/history")).toContainEqual(
      expect.objectContaining({ operation: "DISCLOSE", actorId: id }),
    );
    // Members of user groups stay with the access managers.
    expect(await ask("/api/people/" + id)).toBe(403);
    await office.json(route + "/archive", "PATCH", { archived: true });
    expect(await ask(route)).toBe(201);
  });
});
