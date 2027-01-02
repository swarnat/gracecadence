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

/** May decide what the public sees of the events of a group. */
export const eventPublisher = (
  principal: Principal<"public.publish", Target>,
) => ({
  simulation: principal.simulation,
  canPublish: (target: Target) => principal.allows("public.publish", target),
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

type CatalogPermission = "eventGroup.manage" | "venue.manage";
type CatalogPrincipal = Principal<
  CatalogPermission | typeof calendarEdit,
  Target
>;

/** May manage templates of an event group, or use them in the calendar. */
export const templateEditor = (principal: CatalogPrincipal) => ({
  simulation: principal.simulation,
  manage: (target: Target) => principal.allows("eventGroup.manage", target),
  use: (target: Target) => principal.allows(calendarEdit, target),
});

/** May create and change the event groups or venues of a campus. */
export const catalogManager = (
  principal: CatalogPrincipal,
  permission: CatalogPermission,
) => ({
  simulation: principal.simulation,
  canManage: (campus: Target) => principal.allows(permission, campus),
});

type PersonTarget = { campusId: string | null; groupIds: string[] };
/** Lowest read level: enough to see a person's absences and overlaps in a change preview. */
const personListing = 1;

/** Whether an event change preview may show details of a person. */
export const previewShowsPerson =
  (principal: Principal<"person.read", PersonTarget>) =>
  (target: PersonTarget) =>
    principal.allows("person.read", target, personListing);
