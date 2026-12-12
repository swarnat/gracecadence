import type { Permission } from "@gemeinde/shared";

/** Rights that open the event data overview and its columns. */
export const eventDataPermissions = [
  "event.data.read",
  "event.data.edit",
] as const satisfies readonly Permission[];

/** Rights that show events in the calendar. */
export const calendarPermissions = [
  "calendar.read",
  "event.read",
  "event.edit",
  ...eventDataPermissions,
] as const satisfies readonly Permission[];
