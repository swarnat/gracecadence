import type {
  CancelEventAssignmentsCommand,
  CheckPersonAssignmentConflicts,
  PersonAssignmentCommand,
  ReconcileEventAssignmentsCommand,
  ScheduleAssignmentEffects,
} from "@gemeinde/contracts/service-planning";

export const PERSON_ASSIGNMENT_CHANGES = Symbol("person assignment changes");
export interface PersonAssignmentChanges {
  checkConflicts(query: CheckPersonAssignmentConflicts): Promise<void>;
  change(command: PersonAssignmentCommand): Promise<void>;
}

export const EVENT_ASSIGNMENT_RECONCILIATION = Symbol(
  "event assignment reconciliation",
);
export type EventAssignmentReconciliation = (
  command: ReconcileEventAssignmentsCommand | CancelEventAssignmentsCommand,
) => Promise<ScheduleAssignmentEffects>;
