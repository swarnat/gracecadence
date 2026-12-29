import type { Permission } from "@gemeinde/contracts/access";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useSession } from "../../session";
import { useAdminStore } from "./store";

const get = vi.hoisted(() => vi.fn());
vi.mock("../../api", () => ({
  api: { GET: get },
  result: (value: Promise<unknown>) => value,
  simulateAs: vi.fn(),
  ApiError: class extends Error {},
}));

function signIn(personId: string, permissions: Permission[]) {
  useSession().actor = {
    personId,
    name: "Anna",
    simulation: false,
    totpEnabled: false,
    secondFactorMissing: false,
    rights: permissions.map((permission) => ({
      permission,
      level: 5,
      scope: { kind: "GLOBAL" },
      grantId: "g",
      groupId: "u",
      groupName: "Team",
      roleId: "r",
      roleName: "Rolle",
      bundleName: null,
    })),
  };
}

const venue = (id: string, campusId: string, archivedAt: string | null) => ({
  id,
  name: id,
  campusId,
  archivedAt,
});

describe("admin store", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    get.mockReset();
    get.mockImplementation((path: string) =>
      Promise.resolve(
        path === "/api/directory"
          ? { campuses: [{ id: "c1", name: "Nord" }], settings: {} }
          : [venue("v1", "c1", null)],
      ),
    );
  });

  it("loads each resource once and reloads only what is asked", async () => {
    signIn("p1", ["venue.manage"]);
    const store = useAdminStore();
    await store.ensure("directory", "venues");
    await store.ensure("venues");
    expect(get).toHaveBeenCalledTimes(2);
    await store.reload("venues");
    expect(get).toHaveBeenCalledTimes(3);
    expect(get).toHaveBeenLastCalledWith("/api/venues");
    expect(store.visibleVenues).toHaveLength(1);
  });

  it("skips resources the actor may not manage", async () => {
    signIn("p1", []);
    const store = useAdminStore();
    await store.ensure("venues", "eventGroups", "services");
    expect(get).not.toHaveBeenCalled();
  });

  it("loads again for another actor", async () => {
    signIn("p1", ["venue.manage"]);
    const store = useAdminStore();
    await store.ensure("venues");
    signIn("p2", ["venue.manage"]);
    await store.ensure("venues");
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("names campuses of active event groups that lack a venue", async () => {
    signIn("p1", ["venue.manage", "eventGroup.manage"]);
    get.mockImplementation((path: string) => {
      if (path === "/api/directory")
        return Promise.resolve({
          campuses: [
            { id: "c1", name: "Nord" },
            { id: "c2", name: "Süd" },
          ],
          settings: {},
        });
      if (path === "/api/event-groups")
        return Promise.resolve([
          venue("g1", "c1", null),
          venue("g2", "c2", null),
        ]);
      return Promise.resolve([
        venue("v1", "c1", null),
        venue("v2", "c2", "2027-01-01"),
      ]);
    });
    const store = useAdminStore();
    await store.ensure("directory", "venues", "eventGroups");
    expect(store.campusesWithoutVenue.map((campus) => campus.name)).toEqual([
      "Süd",
    ]);
  });

  it("lists active user groups for whoever manages access", async () => {
    get.mockResolvedValue([
      { id: "u1", state: "ACTIVE", type: { purpose: "USER" } },
      { id: "u2", state: "ARCHIVED", type: { purpose: "USER" } },
      { id: "t1", state: "ACTIVE", type: { purpose: "TEAM" } },
    ]);
    signIn("p1", ["access.manage"]);
    const store = useAdminStore();
    await store.ensure("groups");
    expect(store.userGroups.map(({ id }) => id)).toEqual(["u1"]);
  });
});
