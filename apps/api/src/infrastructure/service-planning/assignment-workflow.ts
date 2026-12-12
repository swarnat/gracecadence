import {
  answerAssignment,
  listPersonalAssignments,
  previewAssignmentLink,
  runAssignmentJob,
  swapPossible,
  type AssignmentJobTransaction,
  type AssignmentKey,
} from "@gemeinde/backend/service-planning";
import type { Prisma } from "@prisma/client";
import { allows, type Actor } from "../../access";
import type { Database, DatabaseReadClient } from "../../database";
import {
  activeEvents,
  eventScheduleInclude,
  eventTarget,
} from "../../event-view";
import type { Mail } from "../../mail";
import { digest } from "../../primitives";
import { eligibleMembership } from "../../service-planning-store";
import { recordAssignmentAnswer } from "../../service-assignment-record";
import { serviceRequestMessage } from "./service-request-mail";

const attemptInclude = {
  position: {
    include: { event: { include: eventScheduleInclude }, service: true },
  },
  person: true,
} as const;
type AttemptRow = Prisma.AssignmentAttemptGetPayload<{
  include: typeof attemptInclude;
}>;

function assignmentState(row: AttemptRow, responseAllowed = false) {
  const { position, person } = row;
  const { event } = position;
  return {
    ...row,
    startsAt: event.appointment.startsAt,
    responseAllowed,
    unavailable: !!(
      row.supersededAt ||
      position.archivedAt ||
      event.archivedAt ||
      event.appointment.archivedAt ||
      event.eventGroup.archivedAt ||
      person.archivedAt
    ),
  };
}

async function responseAllowed(
  db: DatabaseReadClient,
  assignment: AttemptRow,
  actor?: Actor,
) {
  return (
    (!actor ||
      allows(
        actor.rights,
        "service.respond",
        eventTarget(assignment.position.event),
      )) &&
    !!(await db.membership.findFirst({
      where: {
        personId: assignment.personId,
        ...eligibleMembership(assignment.position),
      },
      select: { id: true },
    }))
  );
}

async function loadAssignment(
  db: DatabaseReadClient,
  key: AssignmentKey,
  actor?: Actor,
) {
  const where = "token" in key ? { digest: digest(key.token) } : { id: key.id };
  const assignment = await db.assignmentAttempt.findUnique({
    where,
    include: attemptInclude,
  });
  return (
    assignment &&
    assignmentState(assignment, await responseAllowed(db, assignment, actor))
  );
}

function personalService(
  record: {
    assignment: Pick<
      AttemptRow,
      "id" | "position" | "reconfirm" | "supersededAt"
    > & {
      state: AttemptRow["state"];
    };
    canRespond: boolean;
  },
  actor?: Actor,
) {
  const {
    assignment: { id, position, state, reconfirm, supersededAt },
    canRespond,
  } = record;
  const { appointment, eventGroup } = position.event;
  return {
    id,
    state:
      reconfirm && state === "REQUESTED"
        ? ("RECONFIRM_PENDING" as const)
        : state === "ACCEPTED" && position.state === "SWAP_PENDING"
          ? ("SWAP_PENDING" as const)
          : state,
    positionId: position.id,
    canRespond,
    canSwap:
      !!actor &&
      !actor.simulation &&
      swapPossible(
        {
          attemptState: state,
          superseded: !!supersededAt,
          positionState: position.state,
          archived: !!(
            position.archivedAt ||
            position.event.archivedAt ||
            eventGroup.archivedAt ||
            appointment.archivedAt
          ),
          startsAt: appointment.startsAt,
        },
        new Date(),
      ) &&
      allows(actor.rights, "service.swap", eventTarget(position.event)),
    event: {
      appointment,
      eventGroup: { id: eventGroup.id, name: eventGroup.name },
      title: appointment.title,
    },
    serviceName: position.service.name,
    number: position.number,
  };
}

type Answer = Parameters<typeof answerAssignment>[0];
export async function executeAssignmentAnswer(
  db: Database,
  command: Answer,
  actor: Actor | undefined,
  authorize?: () => Promise<void>,
) {
  const result = await answerAssignment<ReturnType<typeof assignmentState>>(
    command,
    actor,
    {
      now: () => new Date(),
      inTransaction: (work) =>
        db.writeOwned(
          "service-planning",
          actor?.personId ?? null,
          (tx) =>
            work({
              load: (key) => loadAssignment(tx, key, actor),
              async record(assignment, answer, at) {
                db.attribute(assignment.personId);
                await recordAssignmentAnswer(tx, assignment, answer, at);
              },
            }),
          authorize,
        ),
    },
  );
  return { personId: result.personId, entry: personalService(result) };
}

export async function previewPersonalService(db: Database, token: string) {
  return personalService(
    await previewAssignmentLink(
      { name: "service-assignments.preview-link.v1", token },
      {
        load: (key) => loadAssignment(db.readClient("service-planning"), key),
        now: () => new Date(),
      },
    ),
  );
}

export async function listPersonalServices(db: Database, actor: Actor) {
  const results = await listPersonalAssignments(
    { name: "service-assignments.list-mine.v1" },
    actor.personId,
    {
      now: () => new Date(),
      async list(id, now) {
        const attempts = await db
          .readClient("service-planning")
          .assignmentAttempt.findMany({
            where: {
              personId: id,
              supersededAt: null,
              position: {
                archivedAt: null,
                event: {
                  ...activeEvents,
                  appointment: { archivedAt: null, endsAt: { gte: now } },
                },
              },
            },
            include: attemptInclude,
            orderBy: [
              { position: { event: { appointment: { startsAt: "asc" } } } },
              { requestedAt: "desc" },
            ],
          });
        const client = db.readClient("service-planning");
        return Promise.all(
          attempts.map(async (attempt) =>
            assignmentState(
              attempt,
              attempt.state === "REQUESTED" || attempt.state === "ACCEPTED"
                ? await responseAllowed(client, attempt, actor)
                : false,
            ),
          ),
        );
      },
    },
  );
  return results.map((entry) => personalService(entry, actor));
}

type Reminder = AttemptRow & {
  email: string | null;
  startsAt: Date;
  reminderBlocked: boolean;
};
function jobs(
  tx: Prisma.TransactionClient,
  mail: Mail,
): AssignmentJobTransaction<Reminder> {
  return {
    async loadReminder(id) {
      const row = await tx.assignmentAttempt.findUnique({
        where: { id },
        include: attemptInclude,
      });
      return (
        row && {
          ...row,
          email: row.person.email,
          startsAt: row.position.event.appointment.startsAt,
          reminderBlocked: !!(
            row.person.archivedAt ||
            row.position.archivedAt ||
            row.position.event.archivedAt
          ),
        }
      );
    },
    async queueReminder({ id, position }, email) {
      await mail.enqueue(
        "reminder:" + id,
        serviceRequestMessage(mail, {
          to: email,
          attemptId: id,
          service: position.service.name,
          appointment: position.event.appointment,
          reminder: true,
        }),
        id,
      );
    },
    async markReminded(id, remindedAt) {
      await tx.assignmentAttempt.update({
        where: { id },
        data: { remindedAt },
      });
    },
    loadExpiration: (id) =>
      tx.assignmentAttempt.findFirst({
        where: {
          id,
          supersededAt: null,
          position: { archivedAt: null, event: activeEvents },
        },
      }),
    recordExpiration: (assignment, at) =>
      recordAssignmentAnswer(tx, assignment, "DECLINED", at),
  };
}

export function createAssignmentWorker(db: Database, mail: Mail) {
  return {
    onApplicationBootstrap: () =>
      mail.reminders((assignmentId, task) =>
        runAssignmentJob(
          {
            name:
              task === "expire"
                ? "service-assignments.expire.v1"
                : "service-assignments.send-reminder.v1",
            assignmentId,
          },
          {
            now: () => new Date(),
            inTransaction: (work) =>
              db.writeOwned("service-planning", null, (tx) =>
                work(jobs(tx, mail)),
              ),
          },
        ),
      ),
  };
}
