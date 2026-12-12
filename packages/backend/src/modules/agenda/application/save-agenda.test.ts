import type { SaveAgendaCommand } from "@gemeinde/contracts/agenda";
import { describe, expect, it, vi } from "vitest";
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

function memory(state: Awaited<ReturnType<AgendaWriteTransaction["load"]>>) {
  const tx = {
    load: vi.fn(() => Promise.resolve(state)),
    countAssignableServices: vi.fn(() => Promise.resolve(1)),
    countAssignableTeams: vi.fn(() => Promise.resolve(1)),
    countVisiblePeople: vi.fn(() => Promise.resolve(1)),
    countSongs: vi.fn(() => Promise.resolve(1)),
    validArrangement: vi.fn(() => Promise.resolve(true)),
    save: vi.fn(() => Promise.resolve()),
  } satisfies AgendaWriteTransaction;
  const port: AgendaWritePort = { inTransaction: (work) => work(tx) };
  return { port, tx };
}

function command(input: SaveAgendaCommand["input"]): SaveAgendaCommand {
  return { name: "agenda.save.v1", eventId, input };
}

describe("agenda.save.v1 über einen unabhängigen Adapter", () => {
  const state = {
    campusId: "Standort",
    revision: 1,
    canRead: true,
    canEdit: false,
    canAssign: false,
    canChooseSongs: true,
    items: [{ ...item, serviceId }],
  };

  it("ordnet ein Lied zu und übernimmt einen bestehenden Dienstbezug", async () => {
    const { port, tx } = memory(state);
    const song = { id: songId, arrangement: "Akustik", key: "D" };
    await saveAgenda(
      command({ revision: 1, items: [{ ...item, song }] }),
      { simulation: false },
      port,
    );
    expect(tx.countAssignableServices).not.toHaveBeenCalled();
    expect(tx.countSongs).toHaveBeenCalledWith([songId]);
    expect(tx.save).toHaveBeenCalledWith(eventId, {
      revision: 2,
      items: [{ ...item, song, serviceId, teamId: null }],
    });
  });

  it.each([
    { revision: 0, items: [item], error: "conflict" },
    { revision: 1, items: [{ ...item, duration: 10 }], error: "forbidden" },
    { revision: 1, items: [{ ...item, serviceId: null }], error: "forbidden" },
  ])("speichert nicht bei $error", async ({ error, ...input }) => {
    const { port, tx } = memory(state);
    await expect(
      saveAgenda(command(input), { simulation: false }, port),
    ).rejects.toMatchObject({ code: error });
    expect(tx.save).not.toHaveBeenCalled();
  });

  it("weist Schreibzugriffe aus der Simulation vor der Transaktion ab", async () => {
    const { port, tx } = memory(state);
    await expect(
      saveAgenda(
        command({ revision: 1, items: [item] }),
        { simulation: true },
        port,
      ),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(tx.load).not.toHaveBeenCalled();
  });
});
