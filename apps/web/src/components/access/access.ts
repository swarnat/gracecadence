import {
  level,
  type Permission,
  permissions,
  type ScopeKind,
  scopes,
  type Target,
} from "@gemeinde/contracts/access";
import { keysOf } from "@gemeinde/foundation";
import type { Bundle, EventGroup, GrantInput } from "../../types";

/** Permission keys in alphabetical order for selection lists. */
export const permissionKeys = keysOf(permissions).sort();

/** The same as choices with their meaning. */
export const permissionChoices = permissionKeys.map((id) => ({
  id,
  name: `${id} · ${permissions[id].description}`,
}));

/** Security levels 1 … n; their labels are access.levels.<n> in messages. */
export const levelOptions = Array.from(
  { length: level.maxValue ?? 0 },
  (_, index) => index + 1,
);

export type ScopeTarget = { id: string; name: string };
export type TargetsOf = (scope: ScopeKind) => ScopeTarget[];

/** Target of an access explanation for the chosen scope and record. */
export function explainTarget(
  scope: ScopeKind,
  id: string,
  eventGroups: EventGroup[],
): Target {
  if (!id) return {};
  switch (scope) {
    case "GROUP":
      return { groupIds: [id] };
    case "EVENT_GROUP":
      return {
        eventGroupId: id,
        campusId: eventGroups.find((item) => item.id === id)?.campusId,
      };
    case "CAMPUS":
      return { campusId: id };
    default:
      return {};
  }
}

/** Scopes every permission of the single right or chosen bundle allows. */
export function grantScopes(
  grant: GrantInput,
  single: boolean,
  bundles: Bundle[],
): ScopeKind[] {
  let entries: Permission[] = [];
  if (single) entries = grant.permission ? [grant.permission] : [];
  else
    entries =
      bundles
        .find((item) => item.id === grant.bundleId)
        ?.entries.map((entry) => entry.permission) ?? [];
  return scopes.filter((scope) =>
    entries.every((permission) =>
      permissions[permission].scopes.includes(scope),
    ),
  );
}

/** First page that a simulated person can open. */
export function simulationStart(has: (permission: Permission) => boolean) {
  if (has("person.read")) return "/personen";
  if (has("event.read") || has("calendar.read")) return "/kalender";
  return "/meine-dienste";
}
