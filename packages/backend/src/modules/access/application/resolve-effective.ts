import {
  permissionEntry,
  permissions,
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

/** A global grant of full access management makes a person administrator. */
function grantsAdministration(
  grant: StoredGrant,
  entries: readonly PermissionEntry[],
) {
  const required = permissions["access.manage"].level;
  return (
    grant.scope === "GLOBAL" &&
    entries.some(
      ({ permission, level }) =>
        permission === "access.manage" && (level ?? required) >= required,
    )
  );
}

/** The permissions one grant gives a member in one role. */
function grantPermissions(
  grant: StoredGrant,
  { group, role }: Membership,
  historical: boolean,
  atInstant: Date,
): EffectivePermission[] {
  const { entries, bundleName } = grantEntries(
    grant,
    role.id,
    historical,
    atInstant,
  );
  const effective = grantsAdministration(grant, entries)
    ? administratorEntries
    : entries;
  return effective
    .filter(({ permission }) =>
      permissions[permission].scopes.includes(grant.scope),
    )
    .map(({ permission, level }) => ({
      permission,
      level: level ?? permissions[permission].level,
      scope: { kind: grant.scope, id: grant.scopeId ?? undefined },
      grantId: grant.id,
      groupId: group.id,
      groupName: group.name,
      roleId: role.id,
      roleName: role.name,
      bundleName,
    }));
}

/**
 * Effective permissions of the given memberships at an instant. A historic
 * resolution reads group states and bundle revisions as of that instant.
 */
export function resolveEffectivePermissions(
  memberships: Membership[],
  { atInstant, historic }: { atInstant: Date; historic: boolean },
) {
  return memberships.flatMap((membership) => {
    const { group, role } = membership;
    const state = historic ? group.states[0]?.state : group.state;
    if (state !== "ACTIVE" || group.typeId !== role.typeId) return [];
    return group.grants.flatMap((grant) =>
      grantPermissions(grant, membership, historic, atInstant),
    );
  });
}
