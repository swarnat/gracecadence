import {
  answerAssignment,
  listPersonalAssignments,
  previewAssignmentLink,
  runAssignmentJob,
  serviceCapabilities,
  swapPossible,
  type AssignmentJobTransaction,
  type AssignmentKey,
} from "@gemeinde/backend/service-planning";
import type { Notifier } from "@gemeinde/contracts/notifications";
import type { Prisma } from "@prisma/client";
import { principal, type Actor } from "../../access";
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
import { noticeRequest } from "./service-request-notice";
import { serviceRequestMessage } from "./service-request-mail";
import type { UseCaseInput } from "../use-case-input";
import type { WriteDeps } from "../write-transaction";
import { servicePlanningWrite, systemWrite } from "./write";

const attemptInclude = {
  position: {
    include: {
      event: { include: eventScheduleInclude },
      service: {
        include: {
          wikiPage: { select: { id: true, title: true, areaId: true } },
        },
      },
    },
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
  const target = eventTarget(assignment.position.event);
  return (
    (!actor || serviceCapabilities(principal(actor)).canRespond(target)) &&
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

type PersonalState = AttemptRow["state"] | "RECONFIRM_PENDING" | "SWAP_PENDING";

/** The state the person sees: a pending reconfirmation or swap counts as such. */
function personalState(
  state: AttemptRow["state"],
  reconfirm: boolean,
  positionState: AttemptRow["position"]["state"],
): PersonalState {
  if (reconfirm && state === "REQUESTED") return "RECONFIRM_PENDING";
  if (state === "ACCEPTED" && positionState === "SWAP_PENDING")
    return "SWAP_PENDING";
  return state;
}

type SwapCheck = Pick<AttemptRow, "position" | "supersededAt" | "state">;

/** Whether the actor may offer this accepted service for a swap now. */
function canOfferSwap(
  { position, supersededAt, state }: SwapCheck,
  actor?: Actor,
) {
  if (!actor || actor.simulation) return false;
  const { appointment, eventGroup } = position.event;
  const possible = swapPossible(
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
  );
  return (
    possible &&
    serviceCapabilities(principal(actor)).canSwap(eventTarget(position.event))
  );
}

/** The ids of the wiki areas that the actor may read now. */
export type ReadableWikiAreas = (actor: Actor) => Promise<string[]>;

/**
 * `areaIds` are the wiki areas that the person may read. The answer link opens
 * none, so it does not name the instructions either.
 */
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
  areaIds: readonly string[] = [],
) {
  const {
    assignment: { id, position, state, reconfirm, supersededAt },
    canRespond,
  } = record;
  const { appointment, eventGroup } = position.event;
  const { wikiPage } = position.service;
  return {
    id,
    state: personalState(state, reconfirm, position.state),
    positionId: position.id,
    canRespond,
    canSwap: canOfferSwap({ position, supersededAt, state }, actor),
    event: {
      appointment,
      eventGroup: { id: eventGroup.id, name: eventGroup.name },
      title: appointment.title,
    },
    serviceName: position.service.name,
    number: position.number,
    instructions:
      wikiPage && areaIds.includes(wikiPage.areaId)
        ? { id: wikiPage.id, title: wikiPage.title }
        : null,
  };
}

type Answer = Parameters<typeof answerAssignment>[0];
/**
 * Answers an assignment request, either as the signed-in actor or, without
 * an actor, through the answer link.
 */
export async function executeAssignmentAnswer(
  deps: WriteDeps,
  command: Answer,
  actor?: Actor,
) {
  const result = await answerAssignment<ReturnType<typeof assignmentState>>(
    command,
    actor,
    {
      now: () => new Date(),
      inTransaction: (work) =>
        servicePlanningWrite(deps, actor, (tx) =>
          work({
            load: (key) => loadAssignment(tx, key, actor),
            async record(assignment, answer, at) {
              deps.db.attribute(assignment.personId);
              await recordAssignmentAnswer(tx, assignment, answer, at);
            },
          }),
        ),
    },
  );
  return { personId: result.personId, entry: personalService(result) };
}

export async function previewPersonalService(
  db: Database,
  query: UseCaseInput<typeof previewAssignmentLink>,
) {
  return personalService(
    await previewAssignmentLink(query, {
      load: (key) => loadAssignment(db.readClient("service-planning"), key),
      now: () => new Date(),
    }),
  );
}

/** Open services of the person that have not ended yet, earliest first. */
async function upcomingAttempts(
  read: DatabaseReadClient,
  personId: string,
  now: Date,
) {
  return read.assignmentAttempt.findMany({
    where: {
      personId,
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
}

const answerable = new Set<string>(["REQUESTED", "ACCEPTED"]);

export async function listPersonalServices(
  { db, readableAreas }: { db: Database; readableAreas: ReadableWikiAreas },
  actor: Actor,
  query: UseCaseInput<typeof listPersonalAssignments>,
) {
  const read = db.readClient("service-planning");
  const results = await listPersonalAssignments(query, actor.personId, {
    now: () => new Date(),
    async list(id, now) {
      const attempts = await upcomingAttempts(read, id, now);
      return Promise.all(
        attempts.map(async (attempt) =>
          assignmentState(
            attempt,
            answerable.has(attempt.state) &&
              (await responseAllowed(read, attempt, actor)),
          ),
        ),
      );
    },
  });
  const areaIds = results.some(
    ({ assignment }) => assignment.position.service.wikiPage,
  )
    ? await readableAreas(actor)
    : [];
  return results.map((entry) => personalService(entry, actor, areaIds));
}

type Reminder = AttemptRow & {
  email: string | null;
  startsAt: Date;
  reminderBlocked: boolean;
};
function jobs(
  tx: Prisma.TransactionClient,
  mail: Mail,
  notifier: Notifier,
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
    async queueReminder({ id, personId, position }, email) {
      await noticeRequest(notifier, { id, personId }, true);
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

export function createAssignmentWorker(
  db: Database,
  mail: Mail,
  notifier: Notifier,
) {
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
              systemWrite(db, (tx) => work(jobs(tx, mail, notifier))),
          },
        ),
      ),
  };
}
