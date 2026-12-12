import type { Principal } from "@gemeinde/foundation";

type EventDataTarget = { eventGroupId: string; campusId: string };
type EventDataPermission = "settings.manage" | "event.data.edit";
type EventDataPrincipal = Principal<EventDataPermission, EventDataTarget>;

/** Settings managers manage event types and see the data of every event. */
export function eventDataActor(principal: EventDataPrincipal) {
  return {
    simulation: principal.simulation,
    canManage: principal.allows("settings.manage"),
  };
}

/** May change the data and entries of one event; never while simulated. */
export function canEditEventData(
  principal: EventDataPrincipal,
  target: EventDataTarget,
) {
  return (
    !principal.simulation &&
    (principal.allows("settings.manage") ||
      principal.allows("event.data.edit", target))
  );
}
