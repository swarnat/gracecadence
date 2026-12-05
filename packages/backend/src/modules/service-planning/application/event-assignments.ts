import {
  reconcileEventAssignmentsCommand,
  type ReconcileEventAssignmentsCommand,
  type ScheduleAssignmentEffects,
} from "@gemeinde/contracts/service-planning";
import { UseCaseError } from "@gemeinde/foundation";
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

interface EventAssignmentsTransaction {
  activeAssignments(eventId: string): Promise<ActiveAssignment[]>;
  expire(assignment: ActiveAssignment, at: Date): Promise<void>;
  updateDeadline(assignmentId: string, expiresAt: Date): Promise<void>;
  queueJob(
    assignmentId: string,
    runAt: Date,
    task: "expire" | "remind",
  ): Promise<void>;
}

export async function reconcileEventAssignments(
  command: ReconcileEventAssignmentsCommand,
  tx: EventAssignmentsTransaction,
): Promise<ScheduleAssignmentEffects> {
  const parsed = reconcileEventAssignmentsCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { eventId, startsAt, now } = parsed.data;
  const changedPeople = new Set<string>();
  const recipients = new Map<string, string>();

  for (const assignment of await tx.activeAssignments(eventId)) {
    changedPeople.add(assignment.personId);
    if (assignment.pending) {
      const expiresAt = requestDeadline(startsAt, assignment.requestedAt);
      if (assignment.expiresAt <= now || expiresAt <= now) {
        await tx.expire(assignment, now);
        continue;
      }
      if (+expiresAt !== +assignment.expiresAt) {
        await tx.updateDeadline(assignment.id, expiresAt);
        await tx.queueJob(assignment.id, expiresAt, "expire");
        if (
          !assignment.remindedAt &&
          assignment.reminderAt >= assignment.expiresAt &&
          assignment.reminderAt < expiresAt
        )
          await tx.queueJob(assignment.id, assignment.reminderAt, "remind");
      }
    }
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
