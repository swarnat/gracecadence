import {
  permissionEntry,
  permissions,
  type AccessQuery,
  type EffectivePermission,
  type PermissionEntry,
  type ScopeKind,
} from "@gemeinde/contracts/access";
import { keysOf } from "@gemeinde/foundation";

const administratorEntries: PermissionEntry[] = keysOf(permissions).map(
  (permission) => ({ permission, level: 5 }),
);

type BundleRevision = { name: string; entries: unknown };
type StoredGrant = {
  id: string;
  roleId: string | null;
  permission: string | null;
  level: number | null;
  scope: ScopeKind;
  scopeId: string | null;
  bundle:
    | (BundleRevision & {
        archivedAt: Date | null;
        revisions: BundleRevision[];
      })
    | null;
};
type Membership = {
  role: { id: string; typeId: string; name: string };
  group: {
    id: string;
    name: string;
    typeId: string;
    state: string;
    states: { state: string }[];
    grants: StoredGrant[];
  };
};

function grantEntries(
  grant: StoredGrant,
  roleId: string,
  historical: boolean,
  atInstant: Date,
) {
  const bundle = grant.bundle;
  const version = historical ? bundle?.revisions[0] : undefined;
  const bundleName = version?.name ?? bundle?.name ?? null;
  if (
    (grant.roleId && grant.roleId !== roleId) ||
    (bundle?.archivedAt && bundle.archivedAt <= atInstant)
  )
    return { entries: [], bundleName };
  const parsed = permissionEntry.array().safeParse(
    version?.entries ??
      bundle?.entries ?? [
        {
          permission: grant.permission,
          level: grant.level ?? undefined,
        },
      ],
  );
  return { entries: parsed.success ? parsed.data : [], bundleName };
}

export function resolveEffectivePermissions(
  query: Extract<AccessQuery, { name: "access.resolve-effective.v1" }>,
  memberships: Membership[],
  atInstant: Date,
) {
  const result: EffectivePermission[] = [];
  for (const membership of memberships) {
    const { group, role } = membership;
    const state = query.at ? group.states[0]?.state : group.state;
    if (state !== "ACTIVE" || group.typeId !== role.typeId) continue;
    for (const grant of group.grants) {
      const { entries, bundleName } = grantEntries(
        grant,
        role.id,
        !!query.at,
        atInstant,
      );
      const isAdministrator =
        grant.scope === "GLOBAL" &&
        entries.some(
          ({ permission, level }) =>
            permission === "access.manage" &&
            (level ?? permissions["access.manage"].level) >=
              permissions["access.manage"].level,
        );
      for (const entry of isAdministrator ? administratorEntries : entries) {
        const { permission } = entry;
        if (!permissions[permission].scopes.includes(grant.scope)) continue;
        result.push({
          permission,
          level: entry.level ?? permissions[permission].level,
          scope: { kind: grant.scope, id: grant.scopeId ?? undefined },
          grantId: grant.id,
          groupId: group.id,
          groupName: group.name,
          roleId: role.id,
          roleName: role.name,
          bundleName,
        });
      }
    }
  }
  return result;
}
