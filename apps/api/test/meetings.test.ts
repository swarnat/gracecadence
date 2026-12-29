import type {
  CalendarMeeting,
  Meeting,
  MeetingPage,
} from "@gemeinde/contracts/meetings";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { berlinDay, dayIndex } from "../../web/src/date";
import { apiTest } from "./support/api";
import { runDailyJob } from "./support/daily-job";
import { berlinAt, dayAfter } from "./support/dates";

const { env, office, login, person, group, member, grant, invite } = apiTest();
type Client = Pick<typeof office, "json">;

const single = {
  title: "Kindergruppe",
  location: "Gruppenraum 1",
  startsAt: berlinAt(3, "10:00").toISOString(),
  endsAt: berlinAt(3, "11:00").toISOString(),
  eventId: null,
};
/** Five weekly meetings; the first one is in three days. */
const weekly = {
  frequency: "weekly",
  interval: 1,
  weekdays: [dayIndex(dayAfter(3)) + 1],
  startDate: dayAfter(3),
  localTime: "10:00",
  durationMinutes: 60,
  count: 5,
};
const path = (groupId: string) => `/api/groups/${groupId}/meetings`;
const list = (client: Client, groupId: string, period = "upcoming") =>
  client.json<MeetingPage>(`${path(groupId)}?period=${period}`);
const days = ({ meetings }: MeetingPage) =>
  meetings.map(({ startsAt }) => berlinDay(startsAt));
const change = (
  { id, title, location, startsAt, endsAt, event, revision }: Meeting,
  changes: object,
) =>
  office.call(`/api/meetings/${id}`, "PATCH", {
    title,
    location,
    startsAt,
    endsAt,
    eventId: event?.id ?? null,
    revision,
    scope: "single",
    ...changes,
  });
const remove = (id: string, scope: "single" | "all") =>
  office.call(`/api/meetings/${id}/archive`, "PATCH", { scope });

describe("Gruppentreffen", () => {
  it("führt zwei Treffen zum selben Gottesdienst getrennt", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Standort Treffen",
    });
    const services = await office.add("/api/event-groups", {
      name: "Gottesdienst mit Kindergruppen",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Kirche Treffen",
      room: "Saal",
      campusId: campus.id,
    });
    const service = await office.add("/api/events", {
      title: "Familiengottesdienst",
      startsAt: single.startsAt,
      endsAt: single.endsAt,
      venueId: venue.id,
      eventGroupId: services.id,
    });
    const [small, big] = [await group("Minis"), await group("Maxis")];
    for (const { id } of [small, big])
      await office.add(path(id), { ...single, eventId: service.id });

    for (const { id } of [small, big])
      expect((await list(office, id)).meetings).toMatchObject([
        {
          startsAt: single.startsAt,
          event: { id: service.id, title: "Familiengottesdienst" },
        },
      ]);
    const [first] = (await list(office, small.id)).meetings;
    expect((await remove(requireFixture(first).id, "single")).status).toBe(200);
    expect((await list(office, small.id)).meetings).toEqual([]);
    expect((await list(office, big.id)).meetings).toHaveLength(1);
  });

  it("zeigt Mitgliedern die Treffen und lässt nur Berechtigte planen", async () => {
    const circle = await group("Hauskreis Rechte");
    const other = await group("Hauskreis fremd");
    const users = await group("Planung fremder Treffen", "USER");
    const reader = await person("Treffenmitglied");
    await member(circle.id, reader.id, requireFixture(circle.roles[0]).id);
    await member(users.id, reader.id, requireFixture(users.roles[0]).id);
    await invite(reader.id, "treffenmitglied@example.test");
    await grant(users.id, "meeting.edit", "GROUP", other.id);
    const client = await login("treffenmitglied@example.test");
    const outsider = await group("Hauskreis verborgen");

    expect(await client.json("/api/meetings/groups")).toEqual([
      { id: other.id, name: "Hauskreis fremd" },
    ]);
    const created = await office.add(path(circle.id), single);
    expect(await list(client, circle.id)).toMatchObject({
      canRead: true,
      canEdit: false,
      meetings: [{ id: created.id }],
    });
    expect((await list(client, outsider.id)).canRead).toBe(false);
    expect((await client.call(path(circle.id), "POST", single)).status).toBe(
      403,
    );
    expect(
      (
        await client.call(`/api/meetings/${created.id}/archive`, "PATCH", {
          scope: "single",
        })
      ).status,
    ).toBe(403);
    expect((await client.call(path(other.id), "POST", single)).status).toBe(
      201,
    );
  });

  it("legt Serien ohne Dubletten an, verschiebt und beendet sie", async () => {
    const circle = await group("Hauskreis Serie");
    await office.add(path(circle.id), { ...single, rule: weekly });
    const dates = [3, 10, 17, 24, 31].map(dayAfter);
    const before = await list(office, circle.id);
    expect(days(before)).toEqual(dates);
    const [first, second, third] = before.meetings.map((item) => item);

    // One meeting changes on its own, another one is cancelled for a holiday.
    expect(
      (await change(requireFixture(second), { title: "Ausflug" })).status,
    ).toBe(200);
    expect(
      (await change(requireFixture(second), { title: "Zu spät" })).status,
    ).toBe(409);
    expect((await remove(requireFixture(third).id, "single")).status).toBe(200);

    const queue = "gemeinde-meeting-series";
    await runDailyJob(env.databaseUrl, queue);
    await runDailyJob(env.databaseUrl, queue);
    const kept = [dates[0], dates[1], dates[3], dates[4]];
    expect(days(await list(office, circle.id))).toEqual(kept);

    // Moving the whole series by a day keeps the change and the holiday.
    const moved = await change(requireFixture(first), {
      scope: "all",
      startsAt: berlinAt(4, "18:00").toISOString(),
      endsAt: berlinAt(4, "20:00").toISOString(),
    });
    expect(moved.status).toBe(200);
    const after = await list(office, circle.id);
    expect(days(after)).toEqual([4, 10, 25, 32].map(dayAfter));
    expect(after.meetings.map(({ title }) => title)).toEqual([
      "Kindergruppe",
      "Ausflug",
      "Kindergruppe",
      "Kindergruppe",
    ]);
    expect(after.meetings[2]?.startsAt).toBe(
      berlinAt(25, "18:00").toISOString(),
    );

    expect(
      (await remove(requireFixture(after.meetings[0]).id, "all")).status,
    ).toBe(200);
    await runDailyJob(env.databaseUrl, queue);
    expect((await list(office, circle.id)).meetings).toEqual([]);
  });

  it("bringt Treffen eigener Gruppen in Kalender und Abonnement", async () => {
    const own = await group("Chor Kalender");
    const foreign = await group("Band Kalender");
    const reader = await person("Kalendermitglied");
    const role = requireFixture(own.roles[0]).id;
    await member(own.id, reader.id, role, dayAfter(-7));
    await invite(reader.id, "kalendermitglied@example.test");
    const client = await login("kalendermitglied@example.test");
    const rehearsal = await office.add(path(own.id), {
      ...single,
      title: "Chorprobe",
    });
    await office.add(path(foreign.id), single);

    const from = berlinAt(0, "00:00").toISOString();
    const to = berlinAt(7, "00:00").toISOString();
    const calendar = (reads: Client) =>
      reads.json<CalendarMeeting[]>(`/api/meetings?from=${from}&to=${to}`);
    expect(await calendar(client)).toMatchObject([
      {
        id: rehearsal.id,
        group: { id: own.id, name: "Chor Kalender" },
        isMember: true,
        canEdit: false,
      },
    ]);
    const all = await calendar(office);
    for (const { id } of [own, foreign])
      expect(all.find(({ group }) => group.id === id)).toMatchObject({
        isMember: false,
        canEdit: true,
      });

    const feed = await client.add<{ id: string; url: string }>(
      "/api/calendar/feeds",
      { eventGroupId: null },
    );
    const read = async () =>
      (await office.call(new URL(feed.url).pathname)).text();
    const before = await read();
    expect(before.match(/SUMMARY:/g)).toHaveLength(1);
    expect(before).toContain(`UID:${rehearsal.id}@`);
    expect(before).toContain("SUMMARY:Chorprobe");
    expect(before).toContain("DESCRIPTION:Chor Kalender");

    // Whoever leaves the group loses its meetings in both places.
    await member(own.id, reader.id, role, dayAfter(0), "LEFT");
    expect(await calendar(client)).toEqual([]);
    expect(await read()).not.toContain("Chorprobe");
  });
});
