import type { Permission } from "@gemeinde/contracts/access";
import { describe, expect, it, vi } from "vitest";
import { Access, allows } from "./access";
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

describe("Auflösung von Gruppenrechten", () => {
  it("vereinigt Mitgliedschaften und invalidiert die zwischengespeicherten Rechte beim Austritt", async () => {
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
