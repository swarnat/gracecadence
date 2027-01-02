import { randomUUID } from "node:crypto";
import type {
  EventDataView,
  EventField,
  EventType,
  FactKind,
  MissingFacts,
} from "@gemeinde/contracts/event-data";
import type { Offer } from "@gemeinde/contracts/registrations";
import type { Report } from "@gemeinde/contracts/reports";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { apiTest } from "./support/api";
import { berlinAt, dayAfter, futureEnd, futureStart } from "./support/dates";
import { registrationBuilders } from "./support/registrations";

const test = apiTest();
const { env, office, person, group, member, grant, invite, login } = test;
const { camp } = registrationBuilders(test);

const numberField = (label: string, kind?: FactKind): EventField => ({
  id: randomUUID(),
  label,
  kind: "NUMBER",
  required: false,
  archived: false,
  options: [],
  inList: false,
  ...(kind && { fact: { kindId: kind.id, unit: kind.unit } }),
});
const newKind = (name: string, unit: FactKind["unit"]) =>
  office.add<FactKind>("/api/fact-kinds", { name, unit });
const newType = (name: string, ...eventFields: EventField[]) =>
  office.add<EventType>("/api/event-types", { name, eventFields });
const missing = () =>
  office.json<MissingFacts>("/api/event-data/missing-facts");

/** Events that took place two days ago, each of the given type. */
async function place(label: string) {
  const { id: campusId } = await office.add("/api/admin/directory/campuses", {
    name: label,
  });
  const eventGroup = await office.add("/api/event-groups", {
    name: label + "gruppe",
    campusId,
  });
  const venue = await office.add("/api/venues", {
    name: label + "saal",
    room: "Saal",
    campusId,
  });
  const startsAt = berlinAt(-2);
  async function held(title: string, type: EventType) {
    const { id } = await office.add("/api/events", {
      title,
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
      eventGroupId: eventGroup.id,
    });
    await env.db.appointment.updateMany({
      where: { event: { id } },
      data: { startsAt, endsAt: new Date(+startsAt + 3_600_000) },
    });
    const view = await office.json<EventDataView>(
      `/api/events/${id}/type`,
      "PATCH",
      { typeId: type.id, revision: 0 },
    );
    let { revision } = view;
    const send = (values: object) =>
      office.call(`/api/events/${id}/custom-data`, "PATCH", {
        typeId: type.id,
        typeRevision: type.revision,
        revision,
        values,
      });
    return {
      id,
      status: async (values: object) => (await send(values)).status,
      async save(values: object) {
        const response = await send(values);
        expect(response.status).toBe(200);
        ({ revision } = (await response.json()) as EventDataView);
      },
    };
  }
  const report = async (kind: FactKind) => {
    const month = startsAt.toISOString().slice(0, 7);
    const { metrics } = await office.json<Report>(
      `/api/reports?from=${month}&to=${month}&campusId=${campusId}`,
    );
    return requireFixture(metrics.find(({ key }) => key === "fact:" + kind.id));
  };
  return { campusId, eventGroup, held, report };
}

describe("numbers of events", () => {
  it("starts with visitors and offerings", async () => {
    expect(await office.json<FactKind[]>("/api/fact-kinds")).toMatchObject([
      { name: "Besucher", unit: "COUNT" },
      { name: "Kollekte", unit: "EURO" },
    ]);
  });

  it("adds up one number over several event types", async () => {
    const kind = await newKind("Gezählte", "COUNT");
    const people = numberField("Anwesende", kind);
    const guests = numberField("Gäste", kind);
    const service = await newType("Zählgottesdienst", people);
    const concert = await newType("Zählkonzert", guests);
    const { held, report } = await place("Zahlort");
    const first = await held("Erster", service);
    const second = await held("Zweiter", service);
    const evening = await held("Abend", concert);
    const forgotten = await held("Vergessen", concert);
    await first.save({ [people.id]: 120 });
    await second.save({ [people.id]: 0 });
    await evening.save({ [guests.id]: 60 });

    const row = {
      label: "Gezählte",
      total: 180,
      average: 60,
      recorded: { count: 3, expected: 4 },
      provisional: true,
    };
    expect(await report(kind)).toMatchObject(row);
    const listed = (await missing()).entries.map(({ id }) => id);
    expect(listed).toContain(forgotten.id);
    expect(listed).not.toContain(second.id);

    const withdrawn = await place("Aufgegeben");
    const gone = await withdrawn.held("Aufgegeben", service);
    await env.db.eventGroup.update({
      where: { id: withdrawn.eventGroup.id },
      data: { archivedAt: new Date() },
    });
    expect((await missing()).entries.map(({ id }) => id)).not.toContain(
      gone.id,
    );

    await forgotten.save({ [guests.id]: 0 });
    expect((await missing()).entries.map(({ id }) => id)).not.toContain(
      forgotten.id,
    );
    expect(await report(kind)).toMatchObject({
      total: 180,
      average: 45,
      recorded: { count: 4, expected: 4 },
    });
  });

  it("rejects numbers that do not suit the unit", async () => {
    const count = numberField("Zahl", await newKind("Ganze", "COUNT"));
    const money = numberField("Betrag", await newKind("Spende", "EURO"));
    const type = await newType("Zahlentyp", count, money);
    const event = await (await place("Prüfort")).held("Prüfung", type);
    for (const values of [
      { [count.id]: -1 },
      { [count.id]: 1.5 },
      { [money.id]: -0.01 },
      { [money.id]: 1.005 },
    ])
      expect(await event.status(values)).toBe(400);
    await event.save({ [count.id]: 3, [money.id]: 12.34 });
  });

  it("counts earlier values once a field is linked, if they suit", async () => {
    const kind = await newKind("Nachträglich", "COUNT");
    const field = numberField("Frühere Zahl");
    const type = await newType("Alter Typ", field);
    const { held, report } = await place("Altort");
    const good = await held("Passend", type);
    const bad = await held("Krumme Zahl", type);
    const canceled = await held("Ausgefallen", type);
    await canceled.save({ [field.id]: 1.5 });
    // Nobody could correct it any more, so it must not stand in the way.
    await office.json(`/api/events/${canceled.id}/archive`, "PATCH", {});
    await good.save({ [field.id]: 7 });
    await bad.save({ [field.id]: 2.5 });
    const link = () =>
      office.call(`/api/event-types/${type.id}`, "PATCH", {
        name: type.name,
        revision: type.revision,
        eventFields: [{ ...field, fact: { kindId: kind.id, unit: kind.unit } }],
      });
    const refused = await link();
    expect(refused.status).toBe(409);
    expect(await refused.text()).toContain("Krumme Zahl");

    await bad.save({ [field.id]: 2 });
    expect((await link()).status).toBe(200);
    expect((await report(kind)).total).toBe(9);

    // The unit of a linked number belongs to its kind.
    const otherUnit = await office.call(
      `/api/event-types/${type.id}`,
      "PATCH",
      {
        name: type.name,
        revision: type.revision + 1,
        eventFields: [{ ...field, fact: { kindId: kind.id, unit: "EURO" } }],
      },
    );
    expect(otherUnit.status).toBe(400);
  });

  it("links only active kinds, once per type and not for entries", async () => {
    const kind = await newKind("Einmalig", "COUNT");
    const field = numberField("A", kind);
    const post = async (body: object) =>
      (
        await office.call("/api/event-types", "POST", {
          name: "Falsch",
          ...body,
        })
      ).status;
    expect(await post({ eventFields: [field, numberField("B", kind)] })).toBe(
      400,
    );
    expect(await post({ eventFields: [], entryFields: [field] })).toBe(400);
    expect(await post({ eventFields: [{ ...field, defaultValue: 5 }] })).toBe(
      400,
    );
    await office.json(`/api/fact-kinds/${kind.id}`, "PATCH", {
      archived: true,
    });
    expect(await post({ eventFields: [field] })).toBe(400);
  });

  it("lists missing numbers only to those who may enter them", async () => {
    const kind = await newKind("Sichtbar", "COUNT");
    const type = await newType("Sichttyp", numberField("Zahl", kind));
    const own = await place("Eigenes");
    const other = await place("Fremdes");
    const mine = await own.held("Meins", type);
    await other.held("Nicht meins", type);
    const { id } = await person("Zita", "zita-zaehlt@example.test");
    const users = await group("Zählende", "USER");
    await member(users.id, id, requireFixture(users.roles[0]).id);
    await grant(users.id, "event.read");
    await grant(users.id, "event.data.edit", "EVENT_GROUP", own.eventGroup.id);
    await invite(id, "zita-zaehlt@example.test");
    const zita = await login("zita-zaehlt@example.test");
    const { entries } = await zita.json<MissingFacts>(
      "/api/event-data/missing-facts",
    );
    expect(entries).toMatchObject([{ id: mine.id, labels: ["Zahl"] }]);
    expect((await zita.call("/api/fact-kinds")).status).toBe(403);
  });
});

describe("participants of offers", () => {
  it("records a number from the first day on", async () => {
    const { id, groupId } = await camp("Teilnahmelager", 5);
    const record = (attended: number | null, revision: number) =>
      office.call(`/api/offers/${id}/attendance`, "PATCH", {
        attended,
        revision,
      });
    expect((await record(4, 0)).status).toBe(400);

    const startsOn = new Date(dayAfter(-1) + "T00:00:00.000Z");
    await env.db.offer.update({
      where: { id },
      data: { startsOn, endsOn: startsOn, deadline: startsOn },
    });
    const { id: campusId } = await office.add("/api/admin/directory/campuses", {
      name: "Lagerplatz",
    });
    await env.db.group.update({ where: { id: groupId }, data: { campusId } });
    const month = dayAfter(-1).slice(0, 7);
    const row = async () => {
      const report = await office.json<Report>(
        `/api/reports?from=${month}&to=${month}&campusId=${campusId}`,
      );
      return report.metrics.find(({ key }) => key === "offerAttendance");
    };
    expect(await row()).toMatchObject({
      total: null,
      recorded: { count: 0, expected: 1 },
    });
    const saved = (await (await record(4, 0)).json()) as Offer;
    expect(saved.attended).toBe(4);
    expect((await record(5, 0)).status).toBe(409);
    expect(await row()).toMatchObject({
      total: 4,
      recorded: { count: 1, expected: 1 },
    });
  });
});
