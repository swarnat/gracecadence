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

type Groups = { loadGroup(id: string): Promise<RoutineGroup | null> };

/** Requires the right for the group, or globally for the status of people. */
export const assertManages = (
  actor: RoutineActor,
  trigger: RoutineTrigger,
  tx: Groups,
) =>
  assertManagesIn(
    actor,
    trigger.kind === "MEMBERSHIP" ? trigger.groupId : null,
    tx,
  );

/** The same for a group, or for the status of people without one. */
export async function assertManagesIn(
  actor: RoutineActor,
  groupId: string | null,
  tx: Groups,
) {
  if (!groupId) {
    requirePermission(actor, manageRoutines);
    return null;
  }
  const group = requireFound(await tx.loadGroup(groupId));
  requirePermission(actor, manageRoutines, {
    groupIds: [groupId],
    campusId: group.campusId,
  });
  if (!group.isParishGroup)
    throw UseCaseError.invalid("Benutzergruppen haben keine Routinen.");
  return group;
}
