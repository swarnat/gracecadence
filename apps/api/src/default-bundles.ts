import {
  announcementPermissions,
  meetingPermissions,
  offerPermissions,
  postEditorPermissions,
  postPermissions,
  type Permission,
  type PermissionEntry,
} from "@gemeinde/contracts/access";

/**
 * Starting bundles that the seed creates once. Administrators adapt them in
 * the access administration afterwards; the seed never overwrites them.
 */
const personRead = "person.read" satisfies Permission;
const groupRead = "group.read" satisfies Permission;
const membershipEdit = "membership.edit" satisfies Permission;
const absenceEdit = "absence.edit" satisfies Permission;
const wikiEdit = "wiki.edit" satisfies Permission;
const followUpManage = "followup.manage" satisfies Permission;
const mailSend = "mail.send" satisfies Permission;
const reportRead = "report.read" satisfies Permission;
/** Leaders see people up to the contact details. */
const leaderPersonLevel = 3;

const resourceManagement = [
  "resource.read",
  "resource.book",
  "resource.approve",
  "resource.manage",
] as const satisfies readonly Permission[];
const groupReading = [
  groupRead,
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
  membershipEdit,
  ...meetingPermissions,
  ...postPermissions,
  "wiki.read",
  wikiEdit,
  "followup.read",
  followUpManage,
  "routine.manage",
  "eventGroup.manage",
  ...calendarWork,
  "venue.manage",
  "service.read",
  "service.manage",
  "service.assign",
  ...resourceManagement,
  ...offerPermissions,
  absenceEdit,
  mailSend,
  "mail.template.manage",
  "newsletter.manage",
  ...announcementPermissions,
  reportRead,
  "public.publish",
  "settings.manage",
  "audit.read",
] as const satisfies readonly Permission[];

const leaders = [
  personRead,
  ...groupReading,
  membershipEdit,
  ...meetingPermissions,
  ...postEditorPermissions,
  wikiEdit,
  followUpManage,
  ...calendarWork,
  "service.read",
  "service.assign",
  "service.swap",
  "resource.book",
  reportRead,
  absenceEdit,
  mailSend,
] as const satisfies readonly Permission[];

/**
 * For those who lead one group or offer. A bundle can only be granted where
 * all of its permissions apply, so this one holds nothing that a single group
 * cannot limit. `leaders` would show the registrations of a whole campus.
 */
const groupLeaders = [
  personRead,
  groupRead,
  membershipEdit,
  ...meetingPermissions,
  ...postEditorPermissions,
  wikiEdit,
  followUpManage,
  "registration.read",
  absenceEdit,
  mailSend,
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

const leaderEntries = (granted: readonly Permission[]): PermissionEntry[] =>
  granted.map((permission) => ({
    permission,
    level: permission === personRead ? leaderPersonLevel : undefined,
  }));

export const defaultBundles: Record<string, PermissionEntry[]> = {
  Ressourcenmanager: resourceManagement.map((permission) => ({ permission })),
  Büro: office.map((permission) => ({ permission, level: officeLevel })),
  Leitung: leaderEntries(leaders),
  Gruppenleitung: leaderEntries(groupLeaders),
  Mitglied: members.map((permission) => ({ permission })),
};
