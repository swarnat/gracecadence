import {
  announcementPermissions,
  meetingPermissions,
  offerPermissions,
  type Permission,
  type PermissionEntry,
} from "@gemeinde/contracts/access";

/**
 * Starting bundles that the seed creates once. Administrators adapt them in
 * the access administration afterwards; the seed never overwrites them.
 */
const personRead = "person.read" satisfies Permission;
/** Leaders see people up to the contact details. */
const leaderPersonLevel = 3;

const resourceManagement = [
  "resource.read",
  "resource.book",
  "resource.approve",
  "resource.manage",
] as const satisfies readonly Permission[];
const groupReading = [
  "group.read",
  "eventGroup.read",
] as const satisfies readonly Permission[];
const calendarWork = [
  "calendar.read",
  "calendar.edit",
  "event.read",
  "event.edit",
] as const satisfies readonly Permission[];
const officeLevel = 5;

const office = [
  personRead,
  "person.edit",
  "person.archive",
  "person.delete",
  "person.disclose",
  "person.invite",
  "person.import",
  "person.export",
  "person.merge",
  ...groupReading,
  "group.edit",
  "group.type.manage",
  "membership.edit",
  ...meetingPermissions,
  "eventGroup.manage",
  ...calendarWork,
  "venue.manage",
  "service.read",
  "service.manage",
  "service.assign",
  ...resourceManagement,
  ...offerPermissions,
  "absence.edit",
  "mail.send",
  "mail.template.manage",
  ...announcementPermissions,
  "settings.manage",
  "audit.read",
] as const satisfies readonly Permission[];

const leaders = [
  personRead,
  ...groupReading,
  "membership.edit",
  ...meetingPermissions,
  ...calendarWork,
  "service.read",
  "service.assign",
  "service.swap",
  "resource.book",
  "absence.edit",
  "mail.send",
] as const satisfies readonly Permission[];

const members = [
  ...groupReading,
  "calendar.read",
  "event.read",
  "service.respond",
  "service.swap",
  "resource.read",
  "registration.apply",
] as const satisfies readonly Permission[];

export const defaultBundles: Record<string, PermissionEntry[]> = {
  Ressourcenmanager: resourceManagement.map((permission) => ({ permission })),
  Büro: office.map((permission) => ({ permission, level: officeLevel })),
  Leitung: leaders.map((permission) => ({
    permission,
    level: permission === personRead ? leaderPersonLevel : undefined,
  })),
  Mitglied: members.map((permission) => ({ permission })),
};
