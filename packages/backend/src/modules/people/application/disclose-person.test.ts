import type { PersonData } from "@gemeinde/contracts/disclosure";
import { describe, expect, it } from "vitest";
import {
  disclosePerson,
  type PersonDisclosureTransaction,
} from "./disclose-person.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const [keep, twin, older, stranger] = [uuid(1), uuid(2), uuid(3), uuid(4)];
const allRights = ["person.disclose", "person.read"];
const data = { profiles: [] } as unknown as PersonData;

function setup({
  rights = allRights,
  simulation = false,
  users = [] as string[],
} = {}) {
  const collected: string[][] = [];
  const logged: string[] = [];
  const mergedInto: Record<string, string> = { [twin]: keep, [older]: twin };
  const tx: PersonDisclosureTransaction = {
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
              archivedAt: new Date("2027-01-01"),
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
    collect(ids) {
      collected.push([...ids]);
      return Promise.resolve(data);
    },
    log(id) {
      logged.push(id);
      return Promise.resolve();
    },
  };
  const run = (personId = keep) =>
    disclosePerson(
      { simulation, allows: (right) => rights.includes(right) },
      { name: "people.disclose.v1", personId },
      {
        now: () => new Date("2027-02-01T10:00:00Z"),
        inTransaction: (work) => work(tx),
      },
    );
  return { run, collected, logged };
}

describe("disclosing what is stored about a person", () => {
  it("covers all duplicates and logs the access", async () => {
    const { run, collected, logged } = setup();
    expect(await run()).toEqual({
      createdAt: "2027-02-01T10:00:00.000Z",
      person: { id: keep, firstName: "Kim", lastName: "Test" },
      data,
    });
    expect(collected).toEqual([[keep, twin, older]]);
    expect(logged).toEqual([keep]);
  });

  it.each([
    ["a simulation", { simulation: true }, keep, "forbidden"],
    ["a missing right", { rights: ["person.read"] }, keep, "forbidden"],
    [
      "somebody out of sight",
      { rights: ["person.disclose"] },
      keep,
      "forbidden",
    ],
    ["a duplicate in a user group", { users: [older] }, keep, "forbidden"],
    ["a merged duplicate", {}, twin, "conflict"],
    ["an unknown person", {}, stranger, "not_found"],
  ])("refuses %s", async (_, options, personId, code) => {
    const { run, collected, logged } = setup(options);
    await expect(run(personId)).rejects.toMatchObject({ code });
    expect([...collected, ...logged]).toEqual([]);
  });

  it("lets access managers disclose members of user groups", async () => {
    const { run, logged } = setup({
      rights: [...allRights, "access.manage"],
      users: [keep],
    });
    await run();
    expect(logged).toEqual([keep]);
  });
});
