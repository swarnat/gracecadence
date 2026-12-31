import type { Permission } from "@gemeinde/contracts/access";
import type { RoutineTrigger } from "@gemeinde/contracts/routines";
import {
  requireFound,
  requirePermission,
  UseCaseError,
  type Principal,
} from "@gemeinde/foundation";

export type RoutineTarget = { groupIds?: string[]; campusId?: string | null };
export type RoutineActor = Principal<Permission, RoutineTarget>;

export const manageRoutines = "routine.manage" satisfies Permission;

export type RoutineGroup = {
  campusId: string | null;
  name: string;
  /** User groups only hand out rights and have no routines. */
  isParishGroup: boolean;
};

/** Requires the right for the group, or globally for the status of people. */
export async function assertManages(
  actor: RoutineActor,
  trigger: RoutineTrigger,
  tx: { loadGroup(id: string): Promise<RoutineGroup | null> },
) {
  if (trigger.kind === "PERSON_STATUS") {
    requirePermission(actor, manageRoutines);
    return null;
  }
  const group = requireFound(await tx.loadGroup(trigger.groupId));
  requirePermission(actor, manageRoutines, {
    groupIds: [trigger.groupId],
    campusId: group.campusId,
  });
  if (!group.isParishGroup)
    throw UseCaseError.invalid("Benutzergruppen haben keine Routinen.");
  return group;
}
