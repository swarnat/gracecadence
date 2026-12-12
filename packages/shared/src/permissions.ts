import type { Permission, PermissionEntry } from "@gemeinde/contracts/access";
export {
  matchesScope,
  permissions,
  scopes,
  type Permission,
  type PermissionEntry,
  type Scope,
  type ScopeKind,
  type Target,
} from "@gemeinde/contracts/access";

export const fieldLevels = [
  "Namen",
  "Allgemeine Info",
  "Kontaktdetails",
  "Leiterdetails",
  "Administration",
] as const;

export const agendaPermissions = [
  "agenda.read",
  "agenda.edit",
  "agenda.assign",
  "song.assign",
] as const;
export const eventGroupPermissions = [
  ...agendaPermissions,
  "eventGroup.read",
  "eventGroup.manage",
  "calendar.read",
  "calendar.edit",
  "event.read",
  "event.edit",
  "event.data.read",
  "event.data.edit",
  "service.read",
  "service.assign",
] as const;
export const documentPermissions = [
  "document.manage",
  "settings.manage",
] as const;

export {
  songReadPermissions,
  songWritePermissions,
} from "@gemeinde/contracts/songs";

export { personFields, type PersonField } from "@gemeinde/contracts/people";

export const defaultBundles: Record<string, PermissionEntry[]> = {
  Ressourcenmanager: [
    { permission: "resource.read" },
    { permission: "resource.book" },
    { permission: "resource.approve" },
    { permission: "resource.manage" },
  ],
  Büro: (
    [
      "person.read",
      "person.edit",
      "person.archive",
      "person.invite",
      "person.import",
      "person.export",
      "person.merge",
      "group.read",
      "group.edit",
      "group.type.manage",
      "membership.edit",
      "eventGroup.read",
      "eventGroup.manage",
      "calendar.read",
      "calendar.edit",
      "event.read",
      "event.edit",
      "venue.manage",
      "service.read",
      "service.manage",
      "service.assign",
      "resource.read",
      "resource.book",
      "resource.approve",
      "resource.manage",
      "absence.edit",
      "mail.send",
      "mail.template.manage",
      "settings.manage",
      "audit.read",
    ] satisfies readonly Permission[]
  ).map((permission) => ({ permission, level: 5 })),
  Leitung: (
    [
      "person.read",
      "group.read",
      "membership.edit",
      "eventGroup.read",
      "calendar.read",
      "calendar.edit",
      "event.read",
      "event.edit",
      "service.read",
      "service.assign",
      "service.swap",
      "resource.book",
      "absence.edit",
      "mail.send",
    ] satisfies readonly Permission[]
  ).map((permission) => ({
    permission,
    level: permission === "person.read" ? 3 : undefined,
  })),
  Mitglied: (
    [
      "group.read",
      "eventGroup.read",
      "calendar.read",
      "event.read",
      "service.respond",
      "service.swap",
      "resource.read",
    ] satisfies readonly Permission[]
  ).map((permission) => ({ permission })),
};
