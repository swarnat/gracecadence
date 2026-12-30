import type { MeetingPage } from "@gemeinde/contracts/meetings";
import type {
  BookingView,
  SeriesDecision,
} from "@gemeinde/contracts/resources";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { dayIndex } from "../../web/src/date";
import { apiTest } from "./support/api";
import { runDailyJob } from "./support/daily-job";
import { berlinAt, dayAfter } from "./support/dates";
import { waitFor } from "./support/wait";

const { env, office, login, person, group, member, grant, invite } = apiTest();

const time = (day: number, hour = 10) => ({
  startsAt: berlinAt(day, `${hour}:00`).toISOString(),
  endsAt: berlinAt(day, `${hour + 1}:00`).toISOString(),
});
const single = {
  title: "Probe",
  location: "",
  eventId: null,
  ...time(3),
};
const weekly = {
  frequency: "weekly",
  interval: 1,
  weekdays: [dayIndex(dayAfter(3)) + 1],
  startDate: dayAfter(3),
  localTime: "10:00",
  durationMinutes: 60,
  count: 3,
};
const path = (groupId: string) => `/api/groups/${groupId}/meetings`;
const meetings = async (groupId: string) =>
  (await office.json<MeetingPage>(path(groupId))).meetings;
const states = async (groupId: string) =>
  (await meetings(groupId)).map(({ resources }) =>
    resources.map(({ status }) => status).join(),
  );
const active = (resourceId: string) =>
  env.db.booking.count({
    where: { resourceId, status: { in: ["CONFIRMED", "REQUESTED"] } },
  });

async function hall(name: string, extra: object = {}) {
  const campus = await office.add("/api/admin/directory/campuses", { name });
  const room = await office.add("/api/resources", {
    name: "Raum " + name,
    campusId: campus.id,
    kind: "ROOM",
    mode: "DIRECT",
    approvalGroupId: null,
    venueId: null,
    ...extra,
  });
  return { campus, room };
}

describe("Ressourcen für Gruppentreffen", () => {
  it("bucht eine Serie, verschiebt sie und gibt alles wieder frei", async () => {
    const { room } = await hall("Serienbuchung");
    const choir = await group("Chor mit Raum");
    // Somebody else has the room in the second week.
    await office.add("/api/resources/bookings", {
      resourceId: room.id,
      purpose: "Belegung",
      ...time(10),
    });
    const planned = { ...single, rule: weekly, resourceIds: [room.id] };
    expect(
      await office.json("/api/meetings/check-resources", "POST", {
        ...time(3),
        rule: weekly,
        resourceIds: [room.id],
      }),
    ).toEqual([{ resourceId: room.id, ...time(10) }]);
    await office.add(path(choir.id), planned);
    expect(await states(choir.id)).toEqual([
      "CONFIRMED",
      "REQUESTED",
      "CONFIRMED",
    ]);

    // One week later every meeting takes over the day of the next one.
    const [first] = await meetings(choir.id);
    const { id, revision } = requireFixture(first);
    const moved = await office.call(`/api/meetings/${id}`, "PATCH", {
      ...single,
      ...time(4),
      revision,
      scope: "all",
    });
    expect(moved.status).toBe(200);
    expect(await states(choir.id)).toEqual([
      "CONFIRMED",
      "CONFIRMED",
      "CONFIRMED",
    ]);
    await runDailyJob(env.databaseUrl, "gemeinde-meeting-series");
    expect(await active(room.id)).toBe(4);

    const [next, , last] = await meetings(choir.id);
    const archive = (meetingId: string, scope: string) =>
      office.call(`/api/meetings/${meetingId}/archive`, "PATCH", { scope });
    await archive(requireFixture(last).id, "single");
    expect(await active(room.id)).toBe(3);
    await archive(requireFixture(next).id, "all");
    expect(await active(room.id)).toBe(1);
  });

  it("verschiebt eine Serie um eine Woche auf ihre eigenen Zeiten", async () => {
    const { room } = await hall("Wochentausch");
    const band = await group("Band mit Raum");
    await office.add(path(band.id), {
      ...single,
      rule: weekly,
      resourceIds: [room.id],
    });
    const [first] = await meetings(band.id);
    const { id, revision } = requireFixture(first);
    const moved = await office.call(`/api/meetings/${id}`, "PATCH", {
      ...single,
      ...time(10),
      revision,
      scope: "all",
    });
    expect(moved.status).toBe(200);
    expect(await states(band.id)).toEqual([
      "CONFIRMED",
      "CONFIRMED",
      "CONFIRMED",
    ]);
    expect(await active(room.id)).toBe(3);
  });

  it("entscheidet alle Anfragen einer Serie auf einmal", async () => {
    const approvers = await group("Freigabe Serien");
    const { campus, room } = await hall("Serienfreigabe", {
      mode: "APPROVAL",
      approvalGroupId: approvers.id,
    });
    const planned = { ...single, rule: weekly, resourceIds: [room.id] };
    const choir = await group("Chor mit Freigabe");
    await office.add(path(choir.id), planned);
    const band = await group("Band mit Freigabe");
    await office.add(path(band.id), planned);

    const list = () =>
      office.json<BookingView[]>(
        "/api/resources/requests?campusId=" + campus.id,
      );
    // All six requests are there, but the menu counts two decisions.
    const waiting = async () =>
      (await office.json<{ bookings: number }>("/api/tasks")).bookings;
    const others = (await waiting()) - 2;
    const requests = await list();
    expect(requests.map(({ series }) => series?.requests)).toEqual(
      Array<number>(6).fill(3),
    );
    const decide = (id: string, body: object) =>
      office.json<SeriesDecision>(
        `/api/resources/bookings/${id}/series`,
        "PATCH",
        body,
      );
    const [first, second] = requests.map(({ id }) => id);
    expect(
      await decide(requireFixture(first), { status: "CONFIRMED" }),
    ).toEqual({ decided: 3, occupied: [] });
    // The other series wants the same times.
    expect(
      await decide(requireFixture(second), { status: "CONFIRMED" }),
    ).toEqual({ decided: 0, occupied: [time(3), time(10), time(17)] });
    expect(
      await decide(requireFixture(second), {
        status: "REJECTED",
        reason: "Belegt",
      }),
    ).toEqual({ decided: 3, occupied: [] });
    expect(await list()).toEqual([]);
    expect(await waiting()).toBe(others);
    expect(
      [...(await states(choir.id)), ...(await states(band.id))].sort(),
    ).toEqual([
      ...Array<string>(3).fill("CONFIRMED"),
      ...Array<string>(3).fill("REJECTED"),
    ]);
    // Requests that open again get a mail of their own when decided again.
    await env.db.booking.updateMany({
      where: { resourceId: room.id, status: "CONFIRMED" },
      data: { status: "REQUESTED" },
    });
    await decide(requireFixture(first), { status: "CONFIRMED" });
    // One mail for each decision instead of one for each booking.
    expect(
      await env.db.outboundMail.count({
        where: {
          OR: [first, second].map((id) => ({
            key: { startsWith: `booking:series:${id}:` },
          })),
        },
      }),
    ).toBe(3);
  });

  it("fragt an, wenn der Raum während des Speicherns belegt wird", async () => {
    const { room } = await hall("Gleichzeitig");
    const circle = await group("Gleichzeitig geplant");
    let saving: Promise<Response> | undefined;
    await env.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"bookings:" + room.id}, 0))::text`;
        saving = office.call(path(circle.id), "POST", {
          ...single,
          resourceIds: [room.id],
        });
        // The meeting has read the free room and now waits for its turn.
        await waitFor(async () => {
          const [row] = await tx.$queryRaw<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_locks
          WHERE locktype = 'advisory' AND NOT granted
            AND database = (
              SELECT oid FROM pg_database WHERE datname = current_database()
            )`;
          return !!row?.waiting;
        }, "Keine wartende Buchung");
        await tx.booking.create({
          data: { resourceId: room.id, status: "CONFIRMED", ...time(3) },
        });
      },
      { timeout: 20_000 },
    );
    expect((await saving)?.status).toBe(201);
    expect(await states(circle.id)).toEqual(["REQUESTED"]);
  });

  it("braucht das Buchungsrecht nur für zusätzliche Ressourcen", async () => {
    const { campus, room } = await hall("Buchungsrecht Treffen");
    const team = await group("Team mit Raum");
    const users = await group("Leitung Team mit Raum", "USER");
    const leader = await person("Treffenleitung");
    await member(users.id, leader.id, requireFixture(users.roles[0]).id);
    await grant(users.id, "meeting.edit", "GROUP", team.id);
    await invite(leader.id, "treffenleitung@example.test");
    const client = await login("treffenleitung@example.test");
    const input = { ...single, resourceIds: [room.id] };
    expect((await client.call(path(team.id), "POST", input)).status).toBe(403);
    expect(await meetings(team.id)).toEqual([]);

    const meeting = await office.add(path(team.id), input);
    const change = (body: object, revision: number) =>
      client.call(`/api/meetings/${meeting.id}`, "PATCH", {
        ...single,
        scope: "single",
        revision,
        ...body,
      });
    // Moving keeps the room, also without a word about resources.
    expect((await change(time(5), 0)).status).toBe(200);
    expect(await meetings(team.id)).toMatchObject([
      { ...time(5), resources: [{ id: room.id, status: "CONFIRMED" }] },
    ]);
    expect((await change({ resourceIds: [] }, 1)).status).toBe(200);
    expect(await active(room.id)).toBe(0);
    expect((await change({ resourceIds: [room.id] }, 2)).status).toBe(403);
    await grant(users.id, "resource.book", "CAMPUS", campus.id);
    expect((await change({ resourceIds: [room.id] }, 2)).status).toBe(200);
    expect(await active(room.id)).toBe(1);
  });

  it("fragt nach Zustimmung und storniert beim Archivieren der Gruppe", async () => {
    const approvers = await group("Hausmeister Treffen");
    const { room } = await hall("Zustimmung Treffen", {
      mode: "APPROVAL",
      approvalGroupId: approvers.id,
    });
    const circle = await group("Hauskreis mit Raum");
    await office.add(path(circle.id), { ...single, resourceIds: [room.id] });
    expect(await states(circle.id)).toEqual(["REQUESTED"]);
    const booking = await env.db.booking.findFirstOrThrow({
      where: { resourceId: room.id },
    });
    await office.call(`/api/resources/bookings/${booking.id}`, "PATCH", {
      status: "CONFIRMED",
    });
    expect(await states(circle.id)).toEqual(["CONFIRMED"]);
    // The approval holds for the time that was asked for.
    const [meeting] = await meetings(circle.id);
    const { id, revision } = requireFixture(meeting);
    await office.call(`/api/meetings/${id}`, "PATCH", {
      ...single,
      ...time(6),
      revision,
      scope: "single",
    });
    expect(await states(circle.id)).toEqual(["REQUESTED"]);

    const { typeId } = await env.db.group.findUniqueOrThrow({
      where: { id: circle.id },
    });
    const archived = await office.call(`/api/groups/${circle.id}`, "PATCH", {
      name: "Hauskreis mit Raum",
      typeId,
      state: "ARCHIVED",
    });
    expect(archived.status).toBe(200);
    expect(await active(room.id)).toBe(0);
  });
});
