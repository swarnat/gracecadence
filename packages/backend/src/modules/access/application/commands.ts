import {
  bundleCommand,
  grantCommand,
  permissions,
  type BundleCommand,
  type GrantCommand,
  type GrantInput,
  type Permission,
  type ScopeKind,
} from "@gemeinde/contracts/access";
import { UseCaseError, type Principal } from "@gemeinde/foundation";
import {
  checkScope,
  uniquePermissions,
  validateGrantChoice,
} from "../domain/validation.js";

export type AccessActor = {
  simulation: boolean;
  canManage: boolean;
  canExplain: boolean;
};

export function accessActor(
  principal: Principal<"access.manage" | "access.simulate">,
): AccessActor {
  return {
    simulation: principal.simulation,
    canManage: principal.allows("access.manage"),
    canExplain: principal.allows("access.simulate"),
  };
}
type BundleContent = {
  name: string;
  entries: { permission: Permission; level?: number }[];
};
type TimedTransaction<Tx> = {
  inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
  now(): Date;
};

export interface BundleTransaction<Bundle extends { id: string }> {
  activeGrantScopes(bundleId: string): Promise<ScopeKind[]>;
  create(content: BundleContent): Promise<Bundle>;
  update(id: string, content: BundleContent): Promise<Bundle>;
  recordRevision(id: string, content: BundleContent): Promise<void>;
  setArchivedAt(id: string, at: Date | null): Promise<Bundle>;
  archiveActiveGrants(bundleId: string, at: Date): Promise<void>;
}

export interface GrantTransaction<Grant extends { archivedAt: Date | null }> {
  loadGroup(
    id: string,
  ): Promise<{ purpose: string; state: string; typeId: string } | null>;
  roleBelongsToType(roleId: string, typeId: string): Promise<boolean>;
  targetExists(
    scope: Exclude<ScopeKind, "GLOBAL">,
    id: string,
  ): Promise<boolean>;
  loadBundlePermissions(id: string): Promise<Permission[] | null>;
  loadGrant(id: string): Promise<Grant | null>;
  archiveGrant(id: string, at: Date, activeOnly: boolean): Promise<Grant>;
  createGrant(input: GrantInput): Promise<Grant>;
}
export function assertAccess(allowed: boolean) {
  if (!allowed)
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
}

function assertWrite(actor: AccessActor) {
  if (actor.simulation)
    throw new UseCaseError(
      "forbidden",
      "Die Rechte-Simulation ist schreibgeschützt.",
    );
  assertAccess(actor.canManage);
}
function required<T>(entry: T | null): T {
  if (entry === null)
    throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
  return entry;
}
const allowedScopes = (permission: Permission) =>
  permissions[permission].scopes;

export async function changeRoleBundle<Bundle extends { id: string }>(
  command: BundleCommand,
  actor: AccessActor,
  port: TimedTransaction<BundleTransaction<Bundle>>,
) {
  assertWrite(actor);
  const parsed = bundleCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const request = parsed.data;
  if (
    request.name === "role-bundles.archive.v1" ||
    request.name === "role-bundles.restore.v1"
  ) {
    return port.inTransaction(async (tx) => {
      const at = request.name === "role-bundles.archive.v1" ? port.now() : null;
      const bundle = await tx.setArchivedAt(request.bundleId, at);
      if (at) await tx.archiveActiveGrants(bundle.id, at);
      return bundle;
    });
  }
  const { name, entries } = request.input;
  uniquePermissions(entries);
  const content = {
    name,
    entries: entries.map(({ permission, level }) => ({
      permission,
      ...(level ? { level } : {}),
    })),
  };

  return port.inTransaction(async (tx) => {
    let bundle: Bundle;
    if (request.name === "role-bundles.update.v1") {
      const keys = content.entries.map(({ permission }) => permission);
      for (const scope of await tx.activeGrantScopes(request.bundleId))
        checkScope(scope, keys, allowedScopes);
      bundle = await tx.update(request.bundleId, content);
    } else {
      bundle = await tx.create(content);
    }
    await tx.recordRevision(bundle.id, content);
    return bundle;
  });
}

export async function changeAccessGrant<
  Grant extends { archivedAt: Date | null },
>(
  command: GrantCommand,
  actor: AccessActor,
  port: TimedTransaction<GrantTransaction<Grant>>,
) {
  assertWrite(actor);
  const parsed = grantCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const request = parsed.data;
  if (request.name === "access-grants.archive.v1") {
    return port.inTransaction(async (tx) => {
      const grant = required(await tx.loadGrant(request.grantId));
      return grant.archivedAt
        ? grant
        : tx.archiveGrant(request.grantId, port.now(), false);
    });
  }
  const { input } = request;
  validateGrantChoice(input);
  return port.inTransaction(async (tx) => {
    const group = required(await tx.loadGroup(input.recipientId));
    if (group.purpose !== "USER" || group.state === "ARCHIVED")
      throw new UseCaseError(
        "invalid",
        "Der Empfänger muss eine Benutzergruppe sein.",
      );
    if (
      (input.roleId &&
        !(await tx.roleBelongsToType(input.roleId, group.typeId))) ||
      (input.scope !== "GLOBAL" &&
        !(await tx.targetExists(input.scope, required(input.scopeId ?? null))))
    )
      throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
    const keys = input.bundleId
      ? required(await tx.loadBundlePermissions(input.bundleId))
      : [required(input.permission ?? null)];
    checkScope(input.scope, keys, allowedScopes);
    if (request.name === "access-grants.replace.v1")
      await tx.archiveGrant(request.grantId, port.now(), true);
    return tx.createGrant({
      ...input,
      scopeId: input.scopeId ?? null,
      level: input.bundleId ? null : input.level,
    });
  });
}
