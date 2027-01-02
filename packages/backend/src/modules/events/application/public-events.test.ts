import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  getPublicEvent,
  listPublicEvents,
  publicCalendarEntries,
  type PublicEventPort,
  type PublishedEvent,
} from "./public-events.js";

/** Sunday, 3 January 2027, 12:30 in the parish. */
const now = new Date("2027-01-03T11:30:00Z");
const published = (fields: Partial<PublishedEvent> = {}): PublishedEvent => ({
  id: randomUUID(),
  appointmentId: randomUUID(),
  publicTitle: null,
  title: "Gottesdienst",
  description: "",
  startsAt: new Date("2027-01-03T13:00:00Z"),
  endsAt: new Date("2027-01-03T14:00:00Z"),
  venue: { name: "Kirche", room: null, address: "Hauptstraße 1" },
  campus: { id: randomUUID(), name: "Nord" },
  canceledAt: null,
  revision: 3,
  ...fields,
});
const morning = {
  startsAt: new Date("2027-01-03T09:00:00Z"),
  endsAt: new Date("2027-01-03T10:00:00Z"),
};
function memory(...events: PublishedEvent[]) {
  const asked: Date[] = [];
  const port: PublicEventPort = {
    now: () => now,
    published: ({ endsFrom, eventId }) => {
      asked.push(endsFrom);
      return Promise.resolve(
        events.filter(({ id }) => !eventId || id === eventId),
      );
    },
  };
  return { port, asked };
}
const list = { name: "events.list-public.v1" as const, filter: {} };

describe("public events", () => {
  it("leaves out past events but keeps a canceled one until the evening", async () => {
    const { port, asked } = memory(
      published({ title: "Vorbei", ...morning }),
      published({ title: "Abgesagt", ...morning, canceledAt: now }),
      published({ title: "Kommt" }),
    );
    const events = await listPublicEvents(list, port);
    expect(events.map(({ title, canceled }) => [title, canceled])).toEqual([
      ["Abgesagt", true],
      ["Kommt", false],
    ]);
    // The day begins at midnight in the parish, not in UTC.
    expect(asked[0]?.toISOString()).toBe("2027-01-02T23:00:00.000Z");
  });

  it("prefers the title for the public", async () => {
    const event = published({ publicTitle: "Offener Abend" });
    const { port } = memory(event);
    expect(
      await getPublicEvent(
        { name: "events.get-public.v1", eventId: event.id },
        port,
      ),
    ).toMatchObject({ title: "Offener Abend" });
  });

  it("treats internal and unknown events alike", async () => {
    const { port } = memory(published(morning));
    const eventId = randomUUID();
    await expect(
      getPublicEvent({ name: "events.get-public.v1", eventId }, port),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      publicCalendarEntries({ eventId }, port),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("raises the version of a calendar entry when the event is canceled", async () => {
    const event = published();
    const before = await publicCalendarEntries({}, memory(event).port);
    const after = await publicCalendarEntries(
      {},
      memory({ ...event, canceledAt: now }).port,
    );
    expect(before[0]).toMatchObject({
      id: event.appointmentId,
      revision: 3,
      canceled: false,
      location: "Kirche · Hauptstraße 1",
    });
    expect(after[0]).toMatchObject({
      id: event.appointmentId,
      revision: 4,
      canceled: true,
    });
  });
});
