import type { Principal } from "@gemeinde/foundation";

type Target = { campusId?: string | null; eventGroupId?: string };
type EventPermission = "event.edit" | "calendar.edit";
type EventPrincipal = Principal<EventPermission, Target>;
const eventEdit: EventPermission = "event.edit";
const calendarEdit: EventPermission = "calendar.edit";

/** May change a single event: its schedule, data and archiving. */
export const eventEditor = (principal: EventPrincipal) => ({
  simulation: principal.simulation,
  canEdit: (target: Target) => principal.allows(eventEdit, target),
});

/** May change the calendar: series and standalone appointments. */
export const calendarEditor = (principal: EventPrincipal) => ({
  simulation: principal.simulation,
  canEdit: (target: Target) => principal.allows(calendarEdit, target),
});

/** Capabilities shown with an event or event group. */
export const eventCapabilities = (
  principal: EventPrincipal,
  target: Target,
) => ({
  canEdit: principal.allows(eventEdit, target),
  canCalendarEdit: principal.allows(calendarEdit, target),
});

/** Event editors and calendar editors may both book resources for an event. */
export const canEditEvent = (principal: EventPrincipal, target: Target) =>
  principal.allows(eventEdit, target) || principal.allows(calendarEdit, target);
