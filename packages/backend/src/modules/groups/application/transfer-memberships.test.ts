import { describe, expect, it } from "vitest";
import {
  transferMemberships,
  type TransferMembershipsTransaction,
} from "./transfer-memberships.js";

type Row = {
  id: string;
  personId: string;
  groupId: string;
  roleId: string;
  state: "ACTIVE" | "PENDING" | "LEFT";
  validFrom: Date;
  validTo: Date | null;
  archived: boolean;
};
const day = (value: string) => new Date(value + "T00:00:00.000Z");
const from = "11111111-1111-4111-8111-111111111111";
const to = "22222222-2222-4222-8222-222222222222";
const archivedAt = day("2027-06-01");

function memory(rows: Omit<Row, "archived">[]) {
  const table: Row[] = rows.map((row) => ({ ...row, archived: false }));
  let next = 0;
  const tx: TransferMembershipsTransaction = {
    loadMemberships: (personId, groupId) =>
      Promise.resolve(
        table
          .filter(
            (row) =>
              !row.archived &&
              row.personId === personId &&
              (!groupId || row.groupId === groupId),
          )
          .sort((a, b) => +a.validFrom - +b.validFrom),
      ),
    transferMembership: (id, personId) => {
      const row = table.find((entry) => entry.id === id);
      if (row) row.personId = personId;
      return Promise.resolve();
    },
    archiveMembership: (id) => {
      const row = table.find((entry) => entry.id === id);
      if (row) row.archived = true;
      return Promise.resolve();
    },
    addMembership: (personId, membership) => {
      table.push({
        ...membership,
        id: "new-" + String(next++),
        personId,
        archived: false,
      });
      return Promise.resolve();
    },
  };
  const active = (personId: string) =>
    table
      .filter((row) => !row.archived && row.personId === personId)
      .map(({ state, validFrom, validTo }) => ({ state, validFrom, validTo }));
  return { tx, active };
}
const command = {
  name: "memberships.transfer-person.v1" as const,
  fromPersonId: from,
  toPersonId: to,
  archivedAt,
};
const membership = {
  groupId: "group",
  roleId: "role",
  state: "ACTIVE" as const,
};

describe("transferMemberships", () => {
  it("moves a membership the target does not have", async () => {
    const { tx, active } = memory([
      {
        ...membership,
        id: "a",
        personId: from,
        validFrom: day("2027-01-01"),
        validTo: null,
      },
    ]);
    await transferMemberships(command, tx);
    expect(active(from)).toEqual([]);
    expect(active(to)).toEqual([
      { state: "ACTIVE", validFrom: day("2027-01-01"), validTo: null },
    ]);
  });

  it("lets an active membership replace an overlapping left period", async () => {
    const { tx, active } = memory([
      {
        ...membership,
        id: "a",
        personId: from,
        validFrom: day("2027-02-01"),
        validTo: day("2027-03-01"),
      },
      {
        ...membership,
        id: "b",
        personId: to,
        state: "LEFT",
        validFrom: day("2027-01-01"),
        validTo: day("2027-04-01"),
      },
    ]);
    await transferMemberships(command, tx);
    expect(active(to).sort((a, b) => +a.validFrom - +b.validFrom)).toEqual([
      {
        state: "LEFT",
        validFrom: day("2027-01-01"),
        validTo: day("2027-02-01"),
      },
      {
        state: "ACTIVE",
        validFrom: day("2027-02-01"),
        validTo: day("2027-03-01"),
      },
      {
        state: "LEFT",
        validFrom: day("2027-03-01"),
        validTo: day("2027-04-01"),
      },
    ]);
  });

  it("rejects a transfer to the same person", async () => {
    const { tx } = memory([]);
    await expect(
      transferMemberships({ ...command, toPersonId: from }, tx),
    ).rejects.toThrow("Wähle zwei verschiedene Personen aus.");
  });
});
