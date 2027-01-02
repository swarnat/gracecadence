import type {
  EventPublication,
  PublicEvent,
} from "@gemeinde/contracts/event-publication";
import type { PublicFrame } from "@gemeinde/contracts/public-pages";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { dayIndex } from "../../web/src/date";
import { apiTest } from "./support/api";
import { runDailyJob } from "./support/daily-job";
import { berlinAt, dayAfter, futureEnd, futureStart } from "./support/dates";

const test = apiTest();
const { env, office, client, person, group, member, grant, invite, login } =
  test;
const visitor = client();
const path = "/api/public/events";
const publicEvents = (campusId: string) =>
  visitor.json<PublicEvent[]>(`${path}?campusId=${campusId}`);
const change = (id: string, input: object) =>
  office.json(`/api/events/${id}/publication`, "PUT", {
    title: null,
    description: "",
    scope: "single",
    ...input,
  });
const withdraw = (id: string, scope: string) =>
  office.json(`/api/events/${id}/publication/withdraw`, "POST", { scope });

async function place(label: string) {
  const { id: campusId } = await office.add("/api/admin/directory/campuses", {
    name: label,
  });
  const venue = await office.add("/api/venues", {
    name: label + "kirche",
    room: "Saal",
    address: "Hauptstraße 1",
    campusId,
  });
  const eventGroup = await office.add("/api/event-groups", {
    name: label + "gruppe",
    campusId,
  });
  const base = { venueId: venue.id, eventGroupId: eventGroup.id };
  return {
    campusId,
    eventGroupId: eventGroup.id,
    venueId: venue.id,
    event: (title: string, startsAt = futureStart, endsAt = futureEnd) =>
      office.add("/api/events", { ...base, title, startsAt, endsAt }),
    series: (title: string, count: number) => {
      const startDate = dayAfter(3);
      return office.add<{ id: string; eventIds: string[] }>(
        "/api/calendar/series",
        {
          ...base,
          title,
          rule: {
            frequency: "weekly",
            interval: 1,
            weekdays: [dayIndex(startDate) + 1],
            startDate,
            localTime: "10:00",
            durationMinutes: 60,
            count,
          },
        },
      );
    },
  };
}

describe("public pages", () => {
  it("shows exactly the released fields of a published event", async () => {
    const { campusId, venueId, event } = await place("Freiort");
    const { id } = await event("Interner Titel");
    await event("Nur für uns");
    expect(await publicEvents(campusId)).toEqual([]);
    expect((await visitor.call(`${path}/${id}`)).status).toBe(404);
    expect((await visitor.call(`${path}/${id}/calendar.ics`)).status).toBe(404);

    await change(id, {
      title: "Offener Abend",
      description: "Alle sind eingeladen.",
    });
    const shown = {
      id,
      title: "Offener Abend",
      description: "Alle sind eingeladen.",
      startsAt: futureStart,
      endsAt: futureEnd,
      venue: { name: "Freiortkirche", room: "Saal", address: "Hauptstraße 1" },
      campus: { id: campusId, name: "Freiort" },
      canceled: false,
    };
    expect(await publicEvents(campusId)).toEqual([shown]);
    const response = await visitor.call(`${path}/${id}`);
    expect(await response.json()).toEqual(shown);
    expect(response.headers.get("cache-control")).toContain("max-age=60");

    // Moving the event needs no second edit.
    const startsAt = berlinAt(5, "18:00").toISOString();
    const endsAt = berlinAt(5, "20:00").toISOString();
    await office.json("/api/events/" + id, "PATCH", {
      title: "Interner Titel",
      venueId,
      startsAt,
      endsAt,
    });
    expect(await publicEvents(campusId)).toEqual([
      { ...shown, startsAt, endsAt },
    ]);

    const campuses = () => visitor.json<object[]>(path + "/campuses");
    expect(await campuses()).toContainEqual(shown.campus);

    await withdraw(id, "single");
    expect((await visitor.call(`${path}/${id}`)).status).toBe(404);
    expect(await campuses()).not.toContainEqual(shown.campus);
  });

  it("needs the right to publish; editing alone is not enough", async () => {
    const { eventGroupId, event } = await place("Rechteort");
    const { id } = await event("Konzert");
    const { id: personId } = await person("Edda", "edda@example.test");
    const editors = await group("Redaktion", "USER");
    await member(editors.id, personId, requireFixture(editors.roles[0]).id);
    await invite(personId, "edda@example.test");
    for (const right of ["event.edit", "calendar.edit"])
      await grant(editors.id, right, "EVENT_GROUP", eventGroupId);
    const edda = await login("edda@example.test");
    const publication = `/api/events/${id}/publication`;
    const body = { title: null, description: "", scope: "single" };
    expect((await edda.call(publication)).status).toBe(403);
    expect((await edda.call(publication, "PUT", body)).status).toBe(403);
    await grant(editors.id, "public.publish", "EVENT_GROUP", eventGroupId);
    expect((await edda.call(publication, "PUT", body)).status).toBe(200);
  });

  it("lets somebody who only publishes find and open the events", async () => {
    const { eventGroupId, event } = await place("Freigabeort");
    const { id } = await event("Lesung");
    const { id: foreign } = await (await place("Vortragsort")).event("Vortrag");
    const { id: personId } = await person("Pia", "pia@example.test");
    const publishers = await group("Nur Freigabe", "USER");
    await member(
      publishers.id,
      personId,
      requireFixture(publishers.roles[0]).id,
    );
    await invite(personId, "pia@example.test");
    await grant(publishers.id, "public.publish", "EVENT_GROUP", eventGroupId);
    const pia = await login("pia@example.test");
    const period = new URLSearchParams({ from: futureStart, to: futureEnd });
    const found = await pia.json<{ id: string }[]>(
      "/api/events?" + period.toString(),
    );
    expect(found.map((item) => item.id)).toEqual([id]);
    expect((await pia.call("/api/events/" + id)).status).toBe(200);
    expect((await pia.call("/api/events/" + foreign)).status).toBe(403);
    expect(await pia.json("/api/event-groups")).toHaveLength(1);
  });

  it("passes the publication of a series on, also after a split", async () => {
    const { campusId, venueId, series } = await place("Serienort");
    const { eventIds } = await series("Andacht", 4);
    const [first, second, third] = eventIds as [string, string, string];
    await change(first, { scope: "all" });
    await withdraw(second, "single");
    expect(await publicEvents(campusId)).toHaveLength(3);
    await runDailyJob(env.databaseUrl, "gemeinde-calendar-series");
    expect((await visitor.call(`${path}/${second}`)).status).toBe(404);

    // Split the series and let it run longer.
    const { appointment } = await env.db.event.findUniqueOrThrow({
      where: { id: third },
      include: { appointment: true },
    });
    const startDate = dayAfter(17);
    await office.json("/api/calendar/series/occurrences/" + third, "PATCH", {
      scope: "following",
      expectedRevision: appointment.revision,
      schedule: {
        title: "Andacht",
        venueId,
        startsAt: appointment.startsAt,
        endsAt: appointment.endsAt,
      },
      rule: {
        frequency: "weekly",
        interval: 1,
        weekdays: [dayIndex(startDate) + 1],
        startDate,
        localTime: "10:00",
        durationMinutes: 60,
        count: 5,
      },
    });
    // The first one, without the withdrawn second, and five in the new part.
    expect(await publicEvents(campusId)).toHaveLength(6);
    const { series: passedOn } = await office.json<EventPublication>(
      `/api/events/${third}/publication`,
    );
    expect(passedOn).toEqual({ title: null, description: "" });
  });

  it("shows a removed event as canceled or hides it", async () => {
    const { campusId, event } = await place("Absageort");
    const canceled = await event("Fällt aus");
    const hidden = await event("Verschwindet");
    await change(canceled.id, {});
    await change(hidden.id, {});
    const calendar = async () =>
      (await visitor.call(`${path}/calendar.ics?campusId=${campusId}`)).text();
    const uids = (text: string) => text.match(/^UID:.*$/gmu);
    const before = await calendar();
    expect(uids(before)).toHaveLength(2);
    expect(before).not.toContain("CANCELLED");

    await office.json(`/api/events/${canceled.id}/archive`, "PATCH", {});
    await office.json(`/api/events/${hidden.id}/archive`, "PATCH", {
      publicly: "HIDDEN",
    });
    expect(await publicEvents(campusId)).toMatchObject([
      { id: canceled.id, canceled: true },
    ]);
    const after = await calendar();
    expect(after).toContain("STATUS:CANCELLED");
    expect(uids(after)).toHaveLength(1);
    expect(before).toContain(requireFixture(uids(after)?.[0]));
  });

  it("names the parish, its links and the areas with content", async () => {
    const frame = () => visitor.json<PublicFrame>("/api/public/frame");
    await env.db.newsletter.updateMany({ data: { isPublic: false } });
    const { event } = await place("Rahmenort");
    const { id } = await event("Sichtbar");
    await change(id, {});
    const links = {
      imprintUrl: "https://gemeinde.example/impressum",
      privacyUrl: "https://gemeinde.example/datenschutz",
    };
    const settings = {
      name: "Freie Gemeinde",
      reminderHours: 48,
      answerRetentionDays: 30,
    };
    const save = (input: object) =>
      office.call("/api/admin/settings", "PATCH", { ...settings, ...input });
    expect((await save(links)).status).toBe(200);
    const { areas, ...rest } = await frame();
    expect(rest).toEqual({ parish: "Freie Gemeinde", ...links });
    expect(areas).toContain("events");
    expect(areas).not.toContain("newsletters");
    for (const imprintUrl of ["http://gemeinde.example", "javascript:alert(1)"])
      expect((await save({ ...links, imprintUrl })).status).toBe(400);
  });
});
