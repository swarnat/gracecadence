import {
  answerAssignmentCommand,
  assignmentJobCommand,
  type AnswerAssignmentCommand,
  type AssignmentJobCommand,
  type ServicePlanningQuery,
} from "@gemeinde/contracts/service-planning";
import { UseCaseError } from "@gemeinde/foundation";
import {
  availableAssignment,
  canRespond,
  type AssignmentState,
} from "../domain/assignment.js";

type Answer = AnswerAssignmentCommand["answer"];
export type AssignmentKey = { id: string } | { token: string };

export interface AnswerAssignmentTransaction<
  Assignment extends AssignmentState,
> {
  load(key: AssignmentKey): Promise<Assignment | null>;
  record(assignment: Assignment, answer: Answer, at: Date): Promise<void>;
}

type Reminder = {
  id: string;
  state: string;
  remindedAt: Date | null;
  reminderAt: Date;
  expiresAt: Date;
  startsAt: Date;
  email: string | null;
  reminderBlocked: boolean;
};
export interface AssignmentJobTransaction<ReminderState extends Reminder> {
  loadReminder(id: string): Promise<ReminderState | null>;
  queueReminder(reminder: ReminderState, email: string): Promise<void>;
  markReminded(id: string, now: Date): Promise<void>;
  loadExpiration(id: string): Promise<{
    id: string;
    positionId: string;
    state: string;
    expiresAt: Date;
  } | null>;
  recordExpiration(
    assignment: { id: string; positionId: string },
    now: Date,
  ): Promise<void>;
}

type Port<Tx> = {
  now(): Date;
  inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
};

export async function answerAssignment<Assignment extends AssignmentState>(
  command: AnswerAssignmentCommand,
  actor: { personId: string; simulation: boolean } | undefined,
  port: Port<AnswerAssignmentTransaction<Assignment>>,
) {
  if (actor?.simulation)
    throw new UseCaseError(
      "forbidden",
      "Die Rechte-Simulation ist schreibgeschützt.",
    );
  const parsed = answerAssignmentCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const input = parsed.data;
  return port.inTransaction(async (tx) => {
    const now = port.now();
    const viaLink = input.name === "service-assignments.answer-link.v1";
    const key = viaLink ? { token: input.token } : { id: input.assignmentId };
    const assignment = availableAssignment(await tx.load(key), now, viaLink);
    if (!viaLink && actor?.personId !== assignment.personId)
      throw new UseCaseError("forbidden", "Forbidden");
    const same = !viaLink && assignment.state === input.answer;
    if (!same) {
      if (!canRespond(assignment, now, viaLink))
        throw new UseCaseError(
          "conflict",
          "Für diese Position ist keine Rückmeldung mehr möglich.",
        );
      await tx.record(assignment, input.answer, now);
    }
    const updated = { ...assignment, state: input.answer, answeredAt: now };
    return {
      assignment: updated,
      canRespond: canRespond(updated, now, viaLink),
      personId: assignment.personId,
    };
  });
}

export async function runAssignmentJob<ReminderState extends Reminder>(
  command: AssignmentJobCommand,
  port: Port<AssignmentJobTransaction<ReminderState>>,
) {
  const parsed = assignmentJobCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { name, assignmentId } = parsed.data;
  await port.inTransaction(async (tx) => {
    const now = port.now();
    if (name === "service-assignments.expire.v1") {
      const assignment = await tx.loadExpiration(assignmentId);
      if (assignment?.state === "REQUESTED" && assignment.expiresAt <= now)
        await tx.recordExpiration(assignment, now);
      return;
    }
    const reminder = await tx.loadReminder(assignmentId);
    if (
      !reminder ||
      reminder.reminderBlocked ||
      reminder.state !== "REQUESTED" ||
      reminder.remindedAt ||
      reminder.reminderAt > now ||
      reminder.expiresAt <= now ||
      !reminder.email ||
      reminder.startsAt <= now
    )
      return;
    await tx.queueReminder(reminder, reminder.email);
    await tx.markReminded(assignmentId, now);
  });
}

export async function previewAssignmentLink<Assignment extends AssignmentState>(
  query: Extract<
    ServicePlanningQuery,
    { name: "service-assignments.preview-link.v1" }
  >,
  port: { load(key: AssignmentKey): Promise<Assignment | null>; now(): Date },
) {
  const assignment = await port.load({ token: query.token });
  const now = port.now();
  const active = availableAssignment(assignment, now, true);
  return { assignment: active, canRespond: canRespond(active, now, true) };
}

export function listPersonalAssignments<Assignment extends AssignmentState>(
  _query: Extract<
    ServicePlanningQuery,
    { name: "service-assignments.list-mine.v1" }
  >,
  personId: string,
  port: {
    list(personId: string, now: Date): Promise<Assignment[]>;
    now(): Date;
  },
) {
  const now = port.now();
  return port.list(personId, now).then((assignments) =>
    assignments.map((assignment) => ({
      assignment,
      canRespond: canRespond(assignment, now, false),
    })),
  );
}
