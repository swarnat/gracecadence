import { randomUUID } from "node:crypto";
import type { PublicEvent } from "@gemeinde/contracts/event-publication";
import type { ScreenInput } from "@gemeinde/contracts/screens";
import { describe, expect, it } from "vitest";
import {
  createScreen,
  listScreens,
  readScreenImage,
  revokeScreen,
  screenActor,
  updateScreen,
  viewScreen,
  type ScreenContent,
  type ScreenStore,
  type StoredScreen,
} from "./screens.js";

const north: string = randomUUID();
const south: string = randomUUID();
/** Sunday, 3 January 2027, 23:30 in the parish. */
const now = new Date("2027-01-03T22:30:00Z");
const input: ScreenInput = {
  name: "Foyer",
  campusId: north,
  days: 2,
  announcements: false,
};
type Right = "public.publish" | "announcement.manage";

/** Holds the rights for the northern campus, or everywhere without one. */
const person = (rights: Right[], campusId?: string) =>
  screenActor(
    {
      simulation: false,
      allows: (right, target) =>
        rights.includes(right) && (!campusId || target?.campusId === campusId),
    },
    true,
  );
const office = person(["public.publish", "announcement.manage"]);
const event = (startsAt: string) =>
  ({ id: randomUUID(), startsAt }) as PublicEvent;

function memory(events: PublicEvent[] = []) {
  const screens = new Map<string, StoredScreen>();
  const image = { content: new Uint8Array(1), mediaType: "image/png" };
  const announcement = randomUUID();
  const save = (id: string, data: ScreenInput) => {
    const screen = { id, ...data, campus: null, createdAt: now };
    screens.set(id, screen);
    return screen;
  };
  const store = {
    find: (id) => Promise.resolve(screens.get(id) ?? null),
    campusExists: (id) => Promise.resolve([north, south].includes(id)),
    create: (data) => {
      const screen = save(randomUUID(), data);
      return Promise.resolve({ screen, token: screen.id });
    },
    update: (id, data) => Promise.resolve(save(id, data)),
    revoke: (id) => {
      screens.delete(id);
      return Promise.resolve();
    },
  } satisfies ScreenStore;
  const content: ScreenContent = {
    now: () => now,
    findByToken: (token) => Promise.resolve(screens.get(token) ?? null),
    events: () => Promise.resolve(events),
    announcements: {
      list: () =>
        Promise.resolve([{ id: announcement, deleteOn: "2027-01-31" }]),
      image: (id) => Promise.resolve(id === announcement ? image : null),
    },
  };
  const port = {
    inTransaction: <T>(work: (store: ScreenStore) => Promise<T>) => work(store),
  };
  const create = (actor = office, changes: Partial<ScreenInput> = {}) =>
    createScreen(
      actor,
      { name: "screens.create.v1", input: { ...input, ...changes } },
      port,
    );
  return { screens, content, port, image, announcement, create };
}
const forbidden = { code: "forbidden" };
const missing = { code: "not_found" };

describe("foyer screens", () => {
  it("needs the right for the campus and everywhere for all campuses", async () => {
    const { create, port, screens } = memory();
    const local = person(["public.publish"], north);
    await expect(create(local, { campusId: south })).rejects.toMatchObject(
      forbidden,
    );
    await expect(create(local, { campusId: null })).rejects.toMatchObject(
      forbidden,
    );
    await expect(
      create(office, { campusId: randomUUID() }),
    ).rejects.toMatchObject(missing);
    await create(local);
    const { screen } = await create(office, { campusId: south });
    await expect(
      updateScreen(
        local,
        { name: "screens.update.v1", screenId: screen.id, input },
        port,
      ),
    ).rejects.toMatchObject(forbidden);
    await expect(
      revokeScreen(
        local,
        { name: "screens.revoke.v1", screenId: screen.id },
        port,
      ),
    ).rejects.toMatchObject(forbidden);
    const listed = await listScreens(local, { name: "screens.list.v1" }, () =>
      Promise.resolve([...screens.values()]),
    );
    expect(listed.map(({ campusId }) => campusId)).toEqual([north]);
  });

  it("asks for the second right only to switch announcements on", async () => {
    const { create, port } = memory();
    const publisher = person(["public.publish"]);
    await expect(
      create(publisher, { announcements: true }),
    ).rejects.toMatchObject(forbidden);
    const { screen } = await create(office, { announcements: true });
    const renamed = await updateScreen(
      publisher,
      {
        name: "screens.update.v1",
        screenId: screen.id,
        input: { ...input, name: "Saal", announcements: true },
      },
      port,
    );
    expect(renamed).toMatchObject({ name: "Saal", announcements: true });
  });

  it("shows the events of the period, counted in days of the parish", async () => {
    // Shortly before midnight, two days reach until the end of Monday.
    const today = event("2027-01-03T22:45:00Z");
    const tomorrow = event("2027-01-04T22:30:00Z");
    const later = event("2027-01-04T23:30:00Z");
    const { create, content } = memory([today, tomorrow, later]);
    const { token } = await create();
    const shown = await viewScreen({ name: "screens.view.v1", token }, content);
    expect(shown.events).toEqual([today, tomorrow]);
    expect(shown.announcements).toEqual([]);
  });

  it("gives out images only to a screen that shows them", async () => {
    const { create, content, port, announcement, image } = memory();
    const plain = await create();
    const { screen, token } = await create(office, { announcements: true });
    const read = (token: string, announcementId = announcement) =>
      readScreenImage(
        { name: "screens.read-image.v1", token, announcementId },
        content,
      );
    expect(await read(token)).toBe(image);
    await expect(read(plain.token)).rejects.toMatchObject(missing);
    await expect(read(token, randomUUID())).rejects.toMatchObject(missing);

    const switchedOff = { ...content, announcements: undefined };
    expect(
      await viewScreen({ name: "screens.view.v1", token }, switchedOff),
    ).toMatchObject({ announcements: [] });

    await revokeScreen(
      office,
      { name: "screens.revoke.v1", screenId: screen.id },
      port,
    );
    await expect(read(token)).rejects.toMatchObject(missing);
    await expect(
      viewScreen({ name: "screens.view.v1", token }, content),
    ).rejects.toMatchObject(missing);
  });
});
