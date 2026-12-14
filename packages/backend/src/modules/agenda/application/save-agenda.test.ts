import type { SaveAgendaCommand } from "@gemeinde/contracts/agenda";
import { describe, expect, it } from "vitest";
import {
  saveAgenda,
  type AgendaWritePort,
  type AgendaWriteTransaction,
} from "./save-agenda.js";

const eventId = "00000000-0000-4000-8000-000000000001";
const itemId = "00000000-0000-4000-8000-000000000002";
const serviceId = "00000000-0000-4000-8000-000000000003";
const songId = "00000000-0000-4000-8000-000000000004";
const item = {
  id: itemId,
  title: "Lied",
  duration: 5,
  notes: "",
  tasks: [],
  song: null,
};

type Saved = Parameters<AgendaWriteTransaction["save"]>;

/**
 * In-memory agenda store. Nothing is assignable except the songs, so a save
 * only succeeds when it keeps existing service links unchanged.
 */
function memory(state: Awaited<ReturnType<AgendaWriteTransaction["load"]>>) {
  const store: { saved?: Saved; transactionOpened: boolean } = {
    transactionOpened: false,
  };
  const tx: AgendaWriteTransaction = {
    load: () => Promise.resolve(state),
    countAssignableServices: () => Promise.resolve(0),
    countAssignableTeams: () => Promise.resolve(0),
    countVisiblePeople: () => Promise.resolve(0),
    countSongs: (ids) => Promise.resolve(ids.length),
    validArrangement: () => Promise.resolve(true),
    save: (...saved) => {
      store.saved = saved;
      return Promise.resolve();
    },
  };
  const port: AgendaWritePort = {
    inTransaction: (work) => {
      store.transactionOpened = true;
      return work(tx);
    },
  };
  return { port, store };
}

function command(input: SaveAgendaCommand["input"]): SaveAgendaCommand {
  return { name: "agenda.save.v1", eventId, input };
}

describe("agenda.save.v1 with an in-memory adapter", () => {
  const state = {
    campusId: "Standort",
    revision: 1,
    canRead: true,
    canEdit: false,
    canAssign: false,
    canChooseSongs: true,
    items: [{ ...item, serviceId }],
  };

  it("assigns a song and keeps an existing service link", async () => {
    const { port, store } = memory(state);
    const song = { id: songId, arrangement: "Akustik", key: "D" };
    await saveAgenda(
      command({ revision: 1, items: [{ ...item, song }] }),
      { simulation: false },
      port,
    );
    expect(store.saved).toEqual([
      eventId,
      { revision: 2, items: [{ ...item, song, serviceId, teamId: null }] },
    ]);
  });

  it.each([
    { revision: 0, items: [item], error: "conflict" },
    { revision: 1, items: [{ ...item, duration: 10 }], error: "forbidden" },
    { revision: 1, items: [{ ...item, serviceId: null }], error: "forbidden" },
  ])("saves nothing on $error", async ({ error, ...input }) => {
    const { port, store } = memory(state);
    await expect(
      saveAgenda(command(input), { simulation: false }, port),
    ).rejects.toMatchObject({ code: error });
    expect(store.saved).toBeUndefined();
  });

  it("rejects writes from a simulation before opening a transaction", async () => {
    const { port, store } = memory(state);
    await expect(
      saveAgenda(
        command({ revision: 1, items: [item] }),
        { simulation: true },
        port,
      ),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(store.transactionOpened).toBe(false);
  });
});
