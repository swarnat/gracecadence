import { permissions } from "@gemeinde/contracts/access";
import { expect, it } from "vitest";
import { resolveEffectivePermissions } from "./resolve-effective.js";

it("uses the selected historical bundle revision and group state", () => {
  const personId = "00000000-0000-4000-8000-000000000001";
  const role = { id: "member", typeId: "permissions", name: "Mitglied" };
  const group = {
    id: "permissions-group",
    name: "Rechte",
    typeId: role.typeId,
    state: "ACTIVE",
    states: [{ state: "ACTIVE" }],
    grants: [
      {
        id: "bundle-grant",
        roleId: role.id,
        permission: null,
        level: null,
        scope: "GROUP" as const,
        scopeId: "target-group",
        bundle: {
          name: "Aktuell",
          archivedAt: null,
          entries: [{ permission: "wiki.edit" }],
          revisions: [
            {
              name: "Früher",
              entries: [{ permission: "wiki.read", level: 2 }],
            },
          ],
        },
      },
    ],
  };
  const query = { name: "access.resolve-effective.v1", personId } as const;
  const instant = new Date("2024-02-01T22:59:59.999Z");
  const memberships = [{ group, role }];
  expect(
    resolveEffectivePermissions(query, memberships, instant),
  ).toMatchObject([
    { permission: "wiki.edit", level: 4, bundleName: "Aktuell" },
  ]);
  const historical = { ...query, at: "2024-02-01" };
  expect(
    resolveEffectivePermissions(historical, memberships, instant),
  ).toMatchObject([
    { permission: "wiki.read", level: 2, bundleName: "Früher" },
  ]);
  expect(
    resolveEffectivePermissions(
      historical,
      [{ group: { ...group, states: [{ state: "DRAFT" }] }, role }],
      instant,
    ),
  ).toEqual([]);
});

it("grants the full permission catalog only through effective global access management", () => {
  const query = {
    name: "access.resolve-effective.v1",
    personId: "00000000-0000-4000-8000-000000000001",
  } as const;
  const role = { id: "member", typeId: "permissions", name: "Mitglied" };
  const grant = {
    id: "admin-grant",
    roleId: role.id,
    permission: "access.manage",
    level: null as number | null,
    scope: "GLOBAL",
    scopeId: null,
    bundle: null,
  } as const;
  const group = {
    id: "admin-group",
    name: "Verwaltung",
    typeId: role.typeId,
    state: "ACTIVE",
    states: [{ state: "ARCHIVED" }],
    grants: [grant],
  };
  const now = new Date("2026-12-01T10:00:00Z");
  const resolve = (subject = group) =>
    resolveEffectivePermissions(query, [{ group: subject, role }], now);
  expect(resolve()).toEqual(
    Object.keys(permissions).map((permission) => ({
      permission,
      level: 5,
      scope: { kind: "GLOBAL", id: undefined },
      grantId: grant.id,
      groupId: group.id,
      groupName: group.name,
      roleId: role.id,
      roleName: role.name,
      bundleName: null,
    })),
  );
  expect(resolve({ ...group, grants: [] })).toEqual([]);
  expect(resolve({ ...group, grants: [{ ...grant, level: 4 }] })).toMatchObject(
    [{ permission: "access.manage", level: 4 }],
  );
  expect(
    resolve({ ...group, grants: [{ ...grant, roleId: "other-role" }] }),
  ).toEqual([]);
  expect(
    resolveEffectivePermissions(
      { ...query, at: "2026-11-30" },
      [{ group, role }],
      now,
    ),
  ).toEqual([]);
});
