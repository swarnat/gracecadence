import { describe, expect, it } from "vitest";
import {
  deletePerson,
  type PersonDeletionTransaction,
} from "./delete-person.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const [keep, twin, older, stranger] = [uuid(1), uuid(2), uuid(3), uuid(4)];
const archivedAt = new Date("2027-01-01");
const allRights = ["person.delete", "person.read"];

function setup({
  rights = allRights,
  simulation = false,
  archived = true,
  users = [] as string[],
} = {}) {
  const erased: string[][] = [];
  const mergedInto: Record<string, string> = { [twin]: keep, [older]: twin };
  const tx: PersonDeletionTransaction = {
    loadPerson: (id) =>
      Promise.resolve(
        id === stranger
          ? null
          : {
              id,
              firstName: "Kim",
              lastName: "Test",
              campusId: null,
              statusId: null,
              groupIds: [],
              email: null,
              archivedAt: archived ? archivedAt : null,
              mergedIntoId: mergedInto[id] ?? null,
            },
      ),
    hasUserMembership: (id) => Promise.resolve(users.includes(id)),
    mergedInto: (ids) =>
      Promise.resolve(
        Object.keys(mergedInto).filter((id) =>
          ids.includes(mergedInto[id] ?? ""),
        ),
      ),
    erase(ids) {
      erased.push(ids);
      return Promise.resolve();
    },
  };
  const run = (personId = keep) =>
    deletePerson(
      { simulation, allows: (right) => rights.includes(right) },
      { name: "people.delete.v1", personId },
      { inTransaction: (work) => work(tx) },
    );
  return { run, erased };
}

describe("deleting a person", () => {
  it("removes all duplicates before the person", async () => {
    const { run, erased } = setup();
    expect(await run()).toEqual({ ok: true });
    expect(erased).toEqual([[older, twin, keep]]);
  });

  it.each([
    ["an active person", { archived: false }, "conflict"],
    ["a simulation", { simulation: true }, "forbidden"],
    [
      "a missing right",
      { rights: ["person.read", "person.archive"] },
      "forbidden",
    ],
    ["a person out of sight", { rights: ["person.delete"] }, "forbidden"],
    ["a duplicate in a user group", { users: [older] }, "forbidden"],
  ])("refuses %s", async (_, options, code) => {
    const { run, erased } = setup(options);
    await expect(run()).rejects.toMatchObject({ code });
    expect(erased).toEqual([]);
  });

  it("does not find unknown people", async () => {
    await expect(setup().run(stranger)).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("lets access managers delete members of user groups", async () => {
    const { run } = setup({
      rights: [...allRights, "access.manage"],
      users: [keep],
    });
    expect(await run()).toEqual({ ok: true });
  });
});
