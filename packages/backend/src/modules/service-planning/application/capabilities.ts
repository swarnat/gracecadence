import type { Principal } from "@gemeinde/foundation";

/** The scope a permission is checked against: an event, a person or a team. */
type Target = {
  campusId?: string | null;
  eventGroupId?: string;
  groupIds?: string[];
};
type ServicePermission =
  | "service.manage"
  | "service.assign"
  | "service.respond"
  | "service.swap"
  | "absence.edit"
  | "person.read";
type ServicePrincipal = Principal<ServicePermission, Target>;

/** Reading absence reasons needs the most detailed person.read level. */
const absenceReasonLevel = 4;

/** What a person may do in service planning, derived from their permissions. */
export function serviceCapabilities(principal: ServicePrincipal) {
  return {
    simulation: principal.simulation,
    /** Maintains the service catalog; without a team for categories. */
    canManage: (team?: Target) => principal.allows("service.manage", team),
    /** Requests, withdraws and plans services of an event. */
    canAssign: (event: Target) => principal.allows("service.assign", event),
    /** Answers own requests for services of an event. */
    canRespond: (event: Target) => principal.allows("service.respond", event),
    /** Offers own services of an event for a swap. */
    canSwap: (event: Target) => principal.allows("service.swap", event),
    /** Records absences of the person. */
    canEditAbsence: (person: Target) =>
      principal.allows("absence.edit", person),
    /** Sees the reason of the person's absences. */
    canReadAbsenceReason: (person: Target) =>
      principal.allows("person.read", person, absenceReasonLevel),
  };
}
