import type { Permission } from "@gemeinde/contracts/access";
import { describe, expect, it, vi } from "vitest";
import { Access, allows, scoped } from "./access";
import type { Database } from "./database";

function source(
  groupId: string,
  permission: Permission,
  scopeId: string,
  state = "ACTIVE",
) {
  return {
    role: { id: "member", name: "Mitglied", typeId: "users" },
    group: {
      id: groupId,
      name: groupId,
      typeId: "users",
      state,
      grants: [
        {
          id: "grant-" + groupId,
          roleId: "member",
          permission,
          level: null,
          scope: "GROUP",
          scopeId,
          bundle: null,
        },
      ],
    },
  };
}

describe("group right resolution", () => {
  it("merges memberships and invalidates cached rights when a member leaves", async () => {
    const leadership = source("Lesungsleitung", "membership.edit", "Lesung");
    const technician = source("Technikteam", "group.read", "Technik");
    const draft = source("Entwurf", "membership.edit", "Technik", "DRAFT");
    const findMany = vi.fn().mockResolvedValue([leadership, technician, draft]);
    const database = {
      readClient: () => ({ membership: { findMany } }),
      revision: 0,
    };
    const resolver = new Access(
      database as unknown as Database,
      {
        recent: vi.fn(),
        personChanges: vi.fn(),
        accessLogged: vi.fn(),
        activityOf: vi.fn(),
        archivedPeopleAt: vi.fn(),
      },
      {
        accountReference: vi.fn(),
        mayDeliverLink: vi.fn(),
        hasActiveAccount: vi.fn(),
      },
    );
    const before = await resolver.resolve("lea");

    expect(allows(before, "membership.edit", { groupIds: ["Lesung"] })).toBe(
      true,
    );
    expect(allows(before, "group.read", { groupIds: ["Technik"] })).toBe(true);
    expect(allows(before, "membership.edit", { groupIds: ["Technik"] })).toBe(
      false,
    );
    expect(await resolver.resolve("lea")).toBe(before);
    expect(findMany).toHaveBeenCalledTimes(1);

    findMany.mockResolvedValue([technician, draft]);
    database.revision++;
    const after = await resolver.resolve("lea");
    expect(allows(after, "membership.edit", { groupIds: ["Lesung"] })).toBe(
      false,
    );
    expect(allows(after, "group.read", { groupIds: ["Technik"] })).toBe(true);
    expect(findMany).toHaveBeenCalledTimes(2);
  });
});

it("matches nothing without a suitable scope, also inside AND", () => {
  const clauses = { CAMPUS: (ids: string[]) => ({ campusId: { in: ids } }) };
  const nothing = { OR: [{ id: { in: [] } }] };
  expect(scoped([], clauses)).toEqual(nothing);
  expect(scoped([{ kind: "GROUP", id: "team" }], clauses)).toEqual(nothing);
  expect(scoped([{ kind: "CAMPUS", id: "north" }], clauses)).toEqual({
    OR: [{ campusId: { in: ["north"] } }],
  });
  expect(scoped([{ kind: "GLOBAL" }], clauses)).toEqual({});
});
