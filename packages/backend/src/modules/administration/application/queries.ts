import {
  defaultSettings,
  type AdministrationQuery,
  type DirectoryResource,
  type Settings,
} from "@gemeinde/contracts/administration";
import {
  eventGroupPermissions,
  type EffectivePermission,
  type Permission,
} from "@gemeinde/contracts/access";
import { requireAllowed } from "@gemeinde/foundation";

type Query<Name extends AdministrationQuery["name"]> = Extract<
  AdministrationQuery,
  { name: Name }
>;

export async function listVisibleDirectory<Entry>(
  _query: Query<"directory.list-visible.v1">,
  actor: { rights: EffectivePermission[]; canReadStatus: boolean },
  port: {
    groupCampuses(ids: string[]): Promise<(string | null)[]>;
    eventGroupCampuses(ids: string[]): Promise<string[]>;
    campuses(ids?: string[]): Promise<Entry[]>;
    statuses(): Promise<Entry[]>;
    settings(): Promise<(Settings & { id: string }) | null>;
  },
) {
  const everywhere = actor.rights.flatMap(({ permission, scope }) =>
    scope.kind === "GLOBAL" ? [permission] : [],
  );
  const all = everywhere.some(
    (permission) =>
      permission.startsWith("person.") ||
      [
        "settings.manage",
        "group.edit",
        "venue.manage",
        "eventGroup.manage",
      ].includes(permission),
  );
  // Who sees every event group may know the campuses they belong to.
  const allCampuses =
    all ||
    everywhere.some((permission) =>
      (eventGroupPermissions as readonly Permission[]).includes(permission),
    );
  const ids = (kind: EffectivePermission["scope"]["kind"]) =>
    actor.rights.flatMap(({ scope }) =>
      scope.kind === kind && scope.id ? [scope.id] : [],
    );
  let campusIds: string[] | undefined;
  if (!allCampuses) {
    const [groups, events] = await Promise.all([
      port.groupCampuses(ids("GROUP")),
      port.eventGroupCampuses(ids("EVENT_GROUP")),
    ]);
    campusIds = [
      ...ids("CAMPUS"),
      ...groups.filter((id) => id !== null),
      ...events,
    ];
  }
  const [campuses, statuses, settings] = await Promise.all([
    port.campuses(campusIds),
    all || actor.canReadStatus ? port.statuses() : [],
    port.settings(),
  ]);
  return {
    campuses,
    statuses,
    settings: settings ?? { id: "parish", ...defaultSettings },
  };
}

export function listDirectoryForManagement<Entry>(
  query: Query<"directory.list-for-management.v1">,
  canManageSettings: boolean,
  list: (resource: DirectoryResource) => Promise<Entry[]>,
) {
  requireAllowed(canManageSettings);
  return list(query.resource);
}

export function listRecentAudit<Entry>(
  _query: Query<"audit.list-recent.v1">,
  canReadAudit: boolean,
  list: (take: number) => Promise<Entry[]>,
) {
  requireAllowed(canReadAudit);
  return list(200);
}
