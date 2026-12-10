import type { Principal } from "@gemeinde/foundation";

type Target = { campusId?: string | null; eventGroupId?: string };
type EventPermission = "event.edit" | "calendar.edit";
type EventPrincipal = Principal<EventPermission, Target>;

/** May change a single event: its schedule, data and archiving. */
export const eventEditor = (principal: EventPrincipal) => ({
  simulation: principal.simulation,
  canEdit: (target: Target) => principal.allows("event.edit", target),
});

/** May change the calendar: series and standalone appointments. */
export const calendarEditor = (principal: EventPrincipal) => ({
  simulation: principal.simulation,
  canEdit: (target: Target) => principal.allows("calendar.edit", target),
});

/** Capabilities shown with an event or event group. */
export const eventCapabilities = (
  principal: EventPrincipal,
  target: Target,
) => ({
  canEdit: principal.allows("event.edit", target),
  canCalendarEdit: principal.allows("calendar.edit", target),
});

/** Event editors and calendar editors may both book resources for an event. */
export const canEditEvent = (principal: EventPrincipal, target: Target) =>
  principal.allows("event.edit", target) ||
  principal.allows("calendar.edit", target);
