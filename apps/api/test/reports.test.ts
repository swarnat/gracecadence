import { randomUUID } from "node:crypto";
import type {
  MetricKey,
  Report,
  UsageReport,
} from "@gemeinde/contracts/reports";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { apiTest } from "./support/api";
import { runDailyJob } from "./support/daily-job";
import { berlinAt, dayAfter, futureStart, today } from "./support/dates";
import { registrationBuilders } from "./support/registrations";

const test = apiTest();
const { env, office, person, group, member, grant, invite, login } = test;
const { camp, parents, body, submit } = registrationBuilders(test);

const monthOf = (value: string | Date) =>
  new Date(value).toISOString().slice(0, 7);
const reportPath = (from: string, to = from) =>
  `/api/reports?from=${from}&to=${to}`;
const metric = ({ metrics }: Report, key: MetricKey) =>
  requireFixture(metrics.find((row) => row.key === key));
/** The numbers of a campus alone; other tests add records elsewhere. */
const at = async (campusId: string, month: string) => {
  const report = await office.json<Report>(
    `${reportPath(month)}&campusId=${campusId}`,
  );
  return (key: MetricKey) => metric(report, key).total;
};

const campus = (name: string) =>
  office.add("/api/admin/directory/campuses", { name });

/** Three services at an event, one filled, one requested and one open. */
async function plannedEvent(campusId: string, label: string, startsAt: Date) {
  const eventGroup = await office.add("/api/event-groups", {
    name: label + "gruppe",
    campusId,
  });
  const venue = await office.add("/api/venues", {
    name: label + "saal",
    room: "Saal",
    campusId,
  });
  const team = await group(label + "team", "TEAM", { campusId });
  const category = await office.add("/api/service-categories", {
    name: label + "dienste",
  });
  const service = await office.add("/api/services", {
    name: label + "ton",
    teamId: team.id,
    categoryId: category.id,
  });
  const event = await office.add("/api/events", {
    title: label + "gottesdienst",
    venueId: venue.id,
    startsAt: futureStart,
    endsAt: new Date(+new Date(futureStart) + 3_600_000),
    eventGroupId: eventGroup.id,
  });
  await office.json(`/api/events/${event.id}/demand`, "PATCH", {
    serviceId: service.id,
    count: 3,
  });
  const positions = await env.db.position.findMany({
    where: { eventId: event.id },
  });
  for (const [index, state] of (["ACCEPTED", "REQUESTED"] as const).entries())
    await env.db.position.update({
      where: { id: requireFixture(positions[index]).id },
      data: { state },
    });
  // The API plans ahead only; finished months need an event of the past.
  await env.db.appointment.updateMany({
    where: { event: { id: event.id } },
    data: { startsAt, endsAt: new Date(+startsAt + 3_600_000) },
  });
  return { event, name: label + "gruppe" };
}

describe("reports", () => {
  it("counts the same services as the plan, by campus and event group", async () => {
    const { id: campusId } = await campus("Zählort");
    const startsAt = new Date(futureStart);
    const { event, name } = await plannedEvent(campusId, "Zahl", startsAt);
    const month = monthOf(startsAt);
    const read = async () =>
      office.json<Report>(`${reportPath(month)}&campusId=${campusId}`);
    const report = await read();
    expect(report.campuses).toEqual([{ id: campusId, name: "Zählort" }]);
    expect(metric(report, "servicesNeeded")).toMatchObject({
      total: 3,
      provisional: true,
      parts: [{ name, value: 3 }],
    });
    expect(metric(report, "servicesFilled").total).toBe(1);
    expect(metric(report, "servicesRequested").total).toBe(1);
    expect(metric(report, "servicesOpen").total).toBe(1);

    await env.db.event.update({
      where: { id: event.id },
      data: { archivedAt: new Date() },
    });
    expect(metric(await read(), "servicesNeeded").total).toBe(0);
  });

  it("counts members once and ignores a change of the role", async () => {
    const { id: campusId } = await campus("Mitgliederort");
    const choir = await group("Zählchor", "TEAM", { campusId });
    const { typeId } = await env.db.group.findUniqueOrThrow({
      where: { id: choir.id },
    });
    const band = await office.add("/api/groups", {
      name: "Zählband",
      typeId,
      state: "ACTIVE",
      campusId,
    });
    const roleId = requireFixture(choir.roles[0]).id;
    const { id } = await person("Mia", "mia-zaehlt@example.test", { campusId });
    await member(choir.id, id, roleId, dayAfter(-70));
    await member(band.id, id, roleId, dayAfter(-70));
    // The same person goes on in the choir with a second period.
    const row = await env.db.membership.findFirstOrThrow({
      where: { personId: id, groupId: choir.id },
    });
    const change = new Date(today + "T00:00:00.000Z");
    await env.db.membership.update({
      where: { id: row.id },
      data: { validTo: change },
    });
    await env.db.membership.create({
      data: {
        personId: id,
        groupId: choir.id,
        roleId,
        state: "ACTIVE",
        validFrom: change,
      },
    });
    // Somebody who joins later is not a member yet.
    const late = await person("Lina", "lina-zaehlt@example.test");
    await member(choir.id, late.id, roleId, dayAfter(1));
    const now = await at(campusId, today.slice(0, 7));
    expect(now("members")).toBe(1);
    expect(now("people")).toBe(1);
    // Tomorrow may already belong to the next month.
    expect(now("membersJoined")).toBe(
      dayAfter(1).slice(0, 7) === today.slice(0, 7) ? 1 : 0,
    );
    expect(now("membersLeft")).toBe(0);
    const joined = await at(campusId, dayAfter(-70).slice(0, 7));
    expect(joined("membersJoined")).toBe(2);
    // Nobody can tell any more how many there were.
    expect(joined("members")).toBeNull();
  });

  it("counts registrations by the start of the offer", async () => {
    const { id: campusId } = await campus("Lagerort");
    const offer = await camp("Zähllager", 1);
    await env.db.group.update({
      where: { id: offer.groupId },
      data: { campusId },
    });
    for (const { id, session } of await parents(2, "Zahl"))
      await submit(session, body(offer, [id]));
    const starting = await at(campusId, "2037-07");
    expect(starting("registrationsConfirmed")).toBe(1);
    expect(starting("registrationsWaiting")).toBe(1);
    expect(starting("registrationsStaff")).toBe(0);
    expect(starting("registrationsReceived")).toBe(0);
    const received = await at(campusId, today.slice(0, 7));
    expect(received("registrationsReceived")).toBe(2);

    // The registration stays confirmed, but the place is free again.
    await env.db.membership.updateMany({
      where: { groupId: offer.groupId },
      data: { archivedAt: new Date() },
    });
    const left = await at(campusId, "2037-07");
    expect(left("registrationsConfirmed")).toBe(0);
  });

  it("keeps the numbers of a finished month when somebody is deleted", async () => {
    const { id: campusId } = await campus("Abschlussort");
    const past = berlinAt(-75);
    const { event } = await plannedEvent(campusId, "Alt", past);
    const close = () => runDailyJob(env.databaseUrl, "gemeinde-metric-closing");
    await close();
    const closings = await env.db.metricClosing.count();
    expect(closings).toBeGreaterThan(0);
    await env.db.position.updateMany({
      where: { eventId: event.id },
      data: { state: "OPEN" },
    });
    await close();
    expect(await env.db.metricClosing.count()).toBe(closings);
    const closed = await at(campusId, monthOf(past));
    expect(closed("servicesFilled")).toBe(1);
    expect(closed("servicesOpen")).toBe(1);

    await env.db.campus.update({
      where: { id: campusId },
      data: { archivedAt: new Date() },
    });
    const archived = await at(campusId, monthOf(past));
    expect(archived("servicesFilled")).toBe(1);
  });

  it("shows only the campuses of the right, also in the export", async () => {
    const own = await campus("Eigenort");
    const other = await campus("Fremdort");
    const { id } = await person("Lea", "lea-liest@example.test");
    const readers = await group("Leserkreis", "USER");
    await member(readers.id, id, requireFixture(readers.roles[0]).id);
    await invite(id, "lea-liest@example.test");
    const lea = await login("lea-liest@example.test");
    const month = today.slice(0, 7);
    expect((await lea.call(reportPath(month))).status).toBe(403);

    await grant(readers.id, "report.read", "CAMPUS", own.id);
    const report = await lea.json<Report>(reportPath(month));
    expect(report.campuses).toEqual([{ id: own.id, name: "Eigenort" }]);
    const foreign = `${reportPath(month)}&campusId=${other.id}`;
    expect((await lea.call(foreign)).status).toBe(403);
    expect((await lea.call(reportPath(month, "2020-01"))).status).toBe(400);

    const csv = await lea.call(
      `/api/reports/export.csv?from=${month}&to=${month}`,
    );
    expect(csv.headers.get("content-type")).toContain("text/csv");
    const text = await csv.text();
    expect(text).toContain("Eigenort");
    expect(text).toContain("Besetzte Dienste");
    expect(text).not.toContain("Fremdort");

    const pdfPath = `/api/reports/export.pdf?from=${month}&to=${month}`;
    const pdf = await lea.call(pdfPath);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect((await pdf.text()).startsWith("%PDF-")).toBe(true);
    expect((await lea.call(`${pdfPath}&campusId=${other.id}`)).status).toBe(
      403,
    );
  });

  it("lists songs by events and resources by hours, per campus", async () => {
    const { id: campusId } = await campus("Nutzungsort");
    const other = await campus("Ohne Nutzung");
    const startsAt = new Date(Date.now() - 1000);
    const first = await plannedEvent(campusId, "Lied", startsAt);
    const second = await plannedEvent(campusId, "Gesang", startsAt);
    const canceled = await plannedEvent(campusId, "Ausfall", startsAt);
    const upload = new FormData();
    upload.set(
      "file",
      new Blob([
        "#Title=Zähllied\n#Author=Zählerin\n#CCLI=7138371\n---\nSing mit",
      ]),
      "zaehl.sng",
    );
    const song = await office.add("/api/songs", upload);
    const item = () => ({
      id: randomUUID(),
      title: "Lied",
      duration: 5,
      notes: "",
      tasks: [],
      song: { id: song.id, arrangement: "", key: "" },
    });
    // Sung twice in one service, it still counts once.
    for (const { event } of [first, second, canceled])
      await office.json(`/api/events/${event.id}/agenda`, "PATCH", {
        revision: 0,
        items: [item(), item()],
      });
    await office.json(`/api/events/${canceled.event.id}/archive`, "PATCH", {});

    const hall = await office.add("/api/resources", {
      name: "Zählsaal",
      campusId,
      kind: "ROOM",
      mode: "DIRECT",
      approvalGroupId: null,
      venueId: null,
    });
    const from = berlinAt(0, "08:00");
    const book = (offset: number, hours: number) =>
      office.add<{ id: string }>("/api/resources/bookings", {
        resourceId: hall.id,
        startsAt: new Date(+from + offset * 3_600_000).toISOString(),
        endsAt: new Date(+from + (offset + hours) * 3_600_000).toISOString(),
        purpose: "Vertraulich",
      });
    await book(0, 1.5);
    const declined = await book(4, 2);
    await env.db.booking.update({
      where: { id: declined.id },
      data: { status: "CANCELED" },
    });

    const month = today.slice(0, 7);
    const usage = (id: string, path = "") =>
      `/api/reports/usage${path}?from=${month}&to=${month}&campusId=${id}`;
    const { lists } = await office.json<UsageReport>(usage(campusId));
    expect(lists.map(({ key, rows }) => [key, rows])).toEqual([
      [
        "songs",
        [
          {
            id: song.id,
            texts: [
              "Zähllied",
              "Zählerin",
              "https://songselect.ccli.com/songs/7138371/",
            ],
            months: [2],
            total: 2,
          },
        ],
      ],
      [
        "resources",
        [
          {
            id: hall.id,
            texts: ["Zählsaal", "Raum", "Nutzungsort"],
            months: [1.5],
            total: 1.5,
          },
        ],
      ],
    ]);
    const empty = await office.json<UsageReport>(usage(other.id));
    expect(empty.lists.flatMap(({ rows }) => rows)).toEqual([]);

    const csv = await office.call(usage(campusId, "/resources/export.csv"));
    const text = await csv.text();
    expect(text).toContain("Zählsaal");
    expect(text).toContain("1,5");
    expect(text).not.toContain("Vertraulich");
  });
});
