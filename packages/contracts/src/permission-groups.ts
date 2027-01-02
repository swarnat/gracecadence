import type { Permission } from "./permission-catalog.js";

/**
 * Named groups of permissions that web and server both check. Each group is
 * defined once here; derive new groups from these instead of listing the
 * permission keys again.
 */
const eventAccess = [
  "event.read",
  "event.edit",
  // Whoever decides what the public sees has to find and open it.
  "public.publish",
] as const satisfies readonly Permission[];
const serviceAccess = [
  "service.read",
  "service.assign",
] as const satisfies readonly Permission[];

/** Rights that open an agenda or choose its songs. */
export const agendaPermissions = [
  "agenda.read",
  "agenda.edit",
  "agenda.assign",
  "song.assign",
] as const satisfies readonly Permission[];

/** Rights that open the offers and the registrations for them. */
export const offerPermissions = [
  "registration.read",
  "registration.manage",
  "registration.publish",
] as const satisfies readonly Permission[];

/** Rights that show and plan the meetings of a group. */
export const meetingPermissions = [
  "meeting.read",
  "meeting.edit",
] as const satisfies readonly Permission[];

/** Rights that show and change posts of a group that are not published. */
export const postEditorPermissions = [
  "post.edit",
  "post.publish",
] as const satisfies readonly Permission[];

/** Rights that show the posts of a group to people outside of it. */
export const postPermissions = [
  "post.read",
  ...postEditorPermissions,
] as const satisfies readonly Permission[];

/** Rights that open the event data overview and its columns. */
export const eventDataPermissions = [
  "event.data.read",
  "event.data.edit",
] as const satisfies readonly Permission[];

/** Rights to enter numbers that the reports add up. */
export const factEntryPermissions = [
  "event.data.edit",
  "registration.manage",
] as const satisfies readonly Permission[];

/** Rights that let a person open a single event. */
export const eventOpenPermissions = [
  ...agendaPermissions,
  ...eventAccess,
  ...serviceAccess,
  ...eventDataPermissions,
] as const satisfies readonly Permission[];

/** Rights that show events in the calendar. */
export const calendarPermissions = [
  "calendar.read",
  "calendar.edit",
  ...eventOpenPermissions,
] as const satisfies readonly Permission[];

/** Rights that make an event group visible. */
export const eventGroupPermissions = [
  ...agendaPermissions,
  "eventGroup.read",
  "eventGroup.manage",
  "calendar.read",
  "calendar.edit",
  ...eventAccess,
  ...eventDataPermissions,
  ...serviceAccess,
] as const satisfies readonly Permission[];

/** Rights that open the document administration. */
export const documentPermissions = [
  "document.manage",
  "settings.manage",
] as const satisfies readonly Permission[];

/** Rights that open the announcements; each allows only its own actions. */
export const announcementPermissions = [
  "announcement.manage",
  "announcement.download",
] as const satisfies readonly Permission[];
