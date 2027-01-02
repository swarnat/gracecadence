import type {
  EffectivePermission,
  Permission,
} from "@gemeinde/contracts/access";
import { expect, it } from "vitest";
import { listVisibleDirectory } from "./queries.js";

const directory = (permission: Permission, campusId?: string) => {
  const right: EffectivePermission = {
    permission,
    level: 1,
    grantId: "grant",
    groupId: "group",
    groupName: "Gruppe",
    roleId: "role",
    roleName: "Mitglied",
    bundleName: null,
    scope: campusId ? { kind: "CAMPUS", id: campusId } : { kind: "GLOBAL" },
  };
  return listVisibleDirectory<string>(
    { name: "directory.list-visible.v1" },
    { rights: [right], canReadStatus: false },
    {
      groupCampuses: () => Promise.resolve([]),
      eventGroupCampuses: () => Promise.resolve([]),
      campuses: (ids = ["north", "south"]) => Promise.resolve(ids),
      statuses: () => Promise.resolve(["guest"]),
      settings: () => Promise.resolve(null),
    },
  );
};

it("names the campuses to everybody who sees all event groups", async () => {
  expect(await directory("calendar.read")).toMatchObject({
    campuses: ["north", "south"],
    statuses: [],
  });
  expect(await directory("calendar.read", "south")).toMatchObject({
    campuses: ["south"],
  });
  // Other rights do not reveal campuses.
  expect(await directory("wiki.edit")).toMatchObject({ campuses: [] });
});
