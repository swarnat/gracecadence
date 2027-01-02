import { randomUUID } from "node:crypto";
import type { FactKindCommand } from "@gemeinde/contracts/event-data";
import { describe, expect, it } from "vitest";
import {
  changeFactKind,
  listFactKinds,
  type FactKindTransaction,
} from "./fact-kinds.js";

type Kind = Awaited<ReturnType<FactKindTransaction["create"]>>;

const principal = (granted: string[], simulation = false) => ({
  simulation,
  allows: (permission: string) => granted.includes(permission),
});
const office = principal(["settings.manage"]);

function memory() {
  const kinds = new Map<string, Kind>();
  const now = new Date("2027-01-02T10:00:00Z");
  const save = (kind: Kind) => {
    kinds.set(kind.id, kind);
    return Promise.resolve(kind);
  };
  const tx: FactKindTransaction = {
    exists: (id) => Promise.resolve(kinds.has(id)),
    create: (data) => save({ id: randomUUID(), archivedAt: null, ...data }),
    update(id, { name, archived }) {
      const kind = kinds.get(id);
      if (!kind) throw new Error("Updated a kind that does not exist");
      return save({
        ...kind,
        name: name ?? kind.name,
        archivedAt: archived ? now : null,
      });
    },
  };
  return {
    kinds,
    port: {
      inTransaction: <T>(work: (store: typeof tx) => Promise<T>) => work(tx),
    },
  };
}
const create: FactKindCommand = {
  name: "fact-kinds.create.v1",
  input: { name: "Besucher", unit: "COUNT" },
};
const update = (factKindId: string): FactKindCommand => ({
  name: "fact-kinds.update.v1",
  factKindId,
  input: { name: "Gäste", archived: true },
});

describe("fact kinds", () => {
  it("creates, renames and archives a kind", async () => {
    const { port, kinds } = memory();
    const { id } = await changeFactKind(office, create, port);
    expect(kinds.get(id)).toMatchObject({ name: "Besucher", unit: "COUNT" });
    await changeFactKind(office, update(id), port);
    expect(kinds.get(id)).toMatchObject({ name: "Gäste", unit: "COUNT" });
    expect(kinds.get(id)?.archivedAt).not.toBeNull();
  });

  it("does not know a kind that was never created", async () => {
    const { port } = memory();
    await expect(
      changeFactKind(office, update(randomUUID()), port),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("needs the right and changes nothing in a simulation", async () => {
    const { port, kinds } = memory();
    const { id } = await changeFactKind(office, create, port);
    for (const actor of [
      principal(["event.data.edit"]),
      principal(["settings.manage"], true),
    ])
      for (const command of [create, update(id)])
        await expect(
          changeFactKind(actor, command, port),
        ).rejects.toMatchObject({ code: "forbidden" });
    expect([...kinds.values()]).toEqual([
      expect.objectContaining({ name: "Besucher", archivedAt: null }),
    ]);
  });

  it("lists kinds only to those who manage settings", async () => {
    const list = () => Promise.resolve([]);
    const query = { name: "fact-kinds.list.v1" as const };
    await expect(listFactKinds(office, query, list)).resolves.toEqual([]);
    await expect(
      listFactKinds(principal([]), query, list),
    ).rejects.toMatchObject({ code: "forbidden" });
  });
});
