import {
  matchesScope,
  permissions,
  type AccessExplanation,
  type AccessQuery,
  type EffectivePermission,
  type Target,
} from "@gemeinde/contracts/access";
import { personFields } from "@gemeinde/contracts/people";
import { requireAllowed, UseCaseError } from "@gemeinde/foundation";
import type { AccessActor } from "./commands.js";

type Query<Name extends AccessQuery["name"]> = Extract<
  AccessQuery,
  { name: Name }
>;

export function listRoleBundles<Bundle>(
  _query: Query<"role-bundles.list.v1">,
  actor: AccessActor,
  list: () => Promise<Bundle[]>,
) {
  requireAllowed(actor.canManage);
  return list();
}

export function listAccessGrants<Grant>(
  _query: Query<"access-grants.list.v1">,
  actor: AccessActor,
  list: () => Promise<Grant[]>,
) {
  requireAllowed(actor.canManage);
  return list();
}

export async function explainAccess(
  query: Query<"access.explain.v1">,
  actor: AccessActor,
  port: {
    target(personId: string, at?: string): Promise<Target | null>;
    resolve(personId: string, at?: string): Promise<EffectivePermission[]>;
  },
): Promise<AccessExplanation> {
  requireAllowed(actor.canExplain);
  const { personId, permission, field, at, targetPersonId } = query.input;
  const target = targetPersonId
    ? await port.target(targetPersonId, at)
    : query.input.target;
  if (!target) throw UseCaseError.notFound();
  const sources = (await port.resolve(personId, at)).filter(
    (right) =>
      right.permission === permission && matchesScope(right.scope, target),
  );
  const level = Math.max(0, ...sources.map((source) => source.level));
  const requiredLevel = field
    ? personFields[field]
    : permissions[permission].level;
  return { sources, level, requiredLevel, allowed: level >= requiredLevel };
}
