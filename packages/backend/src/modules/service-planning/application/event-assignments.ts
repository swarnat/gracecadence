import {
  reconcileEventAssignmentsCommand,
  type ReconcileEventAssignmentsCommand,
  type ScheduleAssignmentEffects,
} from "@gemeinde/contracts/service-planning";
import { parseInput } from "@gemeinde/foundation";
import { requestDeadline } from "../domain/assignment.js";

type ActiveAssignment = {
  id: string;
  personId: string;
  positionId: string;
  email: string | null;
  pending: boolean;
  requestedAt: Date;
  expiresAt: Date;
  reminderAt: Date;
  remindedAt: Date | null;
};

export interface EventAssignmentsTransaction {
  activeAssignments(eventId: string): Promise<ActiveAssignment[]>;
  expire(assignment: ActiveAssignment, at: Date): Promise<void>;
  updateDeadline(assignmentId: string, expiresAt: Date): Promise<void>;
  queueJob(
    assignmentId: string,
    runAt: Date,
    task: "expire" | "remind",
  ): Promise<void>;
}

/**
 * Moves the answer deadline of a pending request with the event. Requests
 * whose deadline has passed expire; a pending reminder moves along.
 */
async function reschedulePending(
  tx: EventAssignmentsTransaction,
  assignment: ActiveAssignment,
  { startsAt, now }: { startsAt: Date; now: Date },
) {
  const expiresAt = requestDeadline(startsAt, assignment.requestedAt);
  if (assignment.expiresAt <= now || expiresAt <= now) {
    await tx.expire(assignment, now);
    return "expired";
  }
  if (+expiresAt === +assignment.expiresAt) return "unchanged";
  await tx.updateDeadline(assignment.id, expiresAt);
  await tx.queueJob(assignment.id, expiresAt, "expire");
  if (
    !assignment.remindedAt &&
    assignment.reminderAt >= assignment.expiresAt &&
    assignment.reminderAt < expiresAt
  )
    await tx.queueJob(assignment.id, assignment.reminderAt, "remind");
  return "moved";
}

export async function reconcileEventAssignments(
  command: ReconcileEventAssignmentsCommand,
  tx: EventAssignmentsTransaction,
): Promise<ScheduleAssignmentEffects> {
  const { eventId, startsAt, now } = parseInput(
    reconcileEventAssignmentsCommand,
    command,
  );
  const changedPeople = new Set<string>();
  const recipients = new Map<string, string>();

  for (const assignment of await tx.activeAssignments(eventId)) {
    changedPeople.add(assignment.personId);
    if (
      assignment.pending &&
      (await reschedulePending(tx, assignment, { startsAt, now })) === "expired"
    )
      continue;
    if (assignment.email) recipients.set(assignment.personId, assignment.email);
  }

  return {
    changedPeople: [...changedPeople],
    recipients: [...recipients].map(([personId, email]) => ({
      personId,
      email,
    })),
  };
}
