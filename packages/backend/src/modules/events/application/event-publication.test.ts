import { randomUUID } from "node:crypto";
import type { PublicationText } from "@gemeinde/contracts/event-publication";
import { describe, expect, it } from "vitest";
import {
  getEventPublication,
  publishEvent,
  withdrawEvent,
  type PublicationStore,
} from "./event-publication.js";

const [first, second, third, alone] = Array.from({ length: 4 }, () =>
  randomUUID(),
) as [string, string, string, string];
const text = { title: null, description: "Herzlich willkommen" };
const office = { simulation: false, canPublish: () => true };

function memory() {
  const events = new Map<string, PublicationText>();
  let series: PublicationText | null = null;
  const dates = new Map([
    [first, "2027-01-03"],
    [second, "2027-01-10"],
    [third, "2027-01-17"],
  ]);
  const store: PublicationStore = {
    load: (id) => {
      const date = dates.get(id);
      if (!date && id !== alone) return Promise.resolve(null);
      return Promise.resolve({
        target: { eventGroupId: "sonntag", campusId: "nord" },
        published: events.get(id) ?? null,
        series: date ? series : null,
        slot: date ? { seriesId: "serie", date } : null,
      });
    },
    seriesEvents: () =>
      Promise.resolve([...dates].map(([id, date]) => ({ id, date }))),
    saveEvent: (id, value) => {
      if (value) events.set(id, value);
      else events.delete(id);
      return Promise.resolve();
    },
    saveSeries: (_, value) => {
      series = value;
      return Promise.resolve();
    },
  };
  return {
    events,
    store,
    series: () => series,
    port: {
      inTransaction: <T>(work: (store: PublicationStore) => Promise<T>) =>
        work(store),
    },
  };
}
const publish = (eventId: string, scope: "single" | "following" | "all") => ({
  name: "events.publish.v1" as const,
  eventId,
  input: { ...text, scope },
});
const withdraw = (eventId: string, scope: "single" | "following" | "all") => ({
  name: "events.withdraw.v1" as const,
  eventId,
  input: { scope },
});

describe("event publication", () => {
  it("publishes the events of the scope and lets the series pass it on", async () => {
    const one = memory();
    await publishEvent(publish(second, "single"), office, one.port);
    expect([...one.events.keys()]).toEqual([second]);
    expect(one.series()).toBeNull();

    const following = memory();
    await publishEvent(publish(second, "following"), office, following.port);
    expect([...following.events.keys()].sort()).toEqual([second, third].sort());
    expect(following.series()).toEqual(text);

    const all = memory();
    await publishEvent(publish(third, "all"), office, all.port);
    expect(all.events.size).toBe(3);
  });

  it("withdraws one event without ending the publication of its series", async () => {
    const { events, port, series } = memory();
    await publishEvent(publish(first, "all"), office, port);
    await withdrawEvent(withdraw(second, "single"), office, port);
    expect([...events.keys()].sort()).toEqual([first, third].sort());
    expect(series()).toEqual(text);
    await withdrawEvent(withdraw(second, "following"), office, port);
    expect([...events.keys()]).toEqual([first]);
    expect(series()).toBeNull();
  });

  it("refuses a series scope for a single event", async () => {
    const { port, events } = memory();
    await expect(
      publishEvent(publish(alone, "all"), office, port),
    ).rejects.toMatchObject({ code: "invalid" });
    expect(events.size).toBe(0);
  });

  it("needs the right for the event group, also for reading", async () => {
    const { port, store, events } = memory();
    const editor = { simulation: false, canPublish: () => false };
    await expect(
      publishEvent(publish(first, "single"), editor, port),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      withdrawEvent(withdraw(first, "single"), editor, port),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      getEventPublication(
        { name: "events.get-publication.v1", eventId: first },
        editor,
        store,
      ),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      publishEvent(
        publish(first, "single"),
        { ...office, simulation: true },
        port,
      ),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(events.size).toBe(0);
  });
});
