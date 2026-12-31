import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { Notifier } from "@gemeinde/contracts/notifications";
import {
  cancelEventAssignmentsCommand,
  type ReconcileEventAssignmentsCommand,
} from "@gemeinde/contracts/service-planning";
import { parseInput } from "@gemeinde/foundation";
import {
  reconcileEventAssignments,
  requestDeadline,
} from "@gemeinde/backend/service-planning";
import type { AppConfig } from "../../config";
import type { Database } from "../../database";
import type { Mail } from "../../mail";
import { digest, hours, serviceResponseToken } from "../../primitives";
import {
  activeAssignmentStates,
  recordAssignmentAnswer,
} from "../../service-assignment-record";
import { noticeRequest } from "./service-request-notice";
import type { EventAssignmentReconciliation } from "../../service-planning-command";

export async function cancelAssignments(
  tx: Prisma.TransactionClient,
  mail: Pick<Mail, "enqueue">,
  position: Prisma.PositionWhereInput,
  now: Date,
) {
  const attempts = await tx.assignmentAttempt.findMany({
    where: {
      state: { in: [...activeAssignmentStates] },
      supersededAt: null,
      position: { ...position, archivedAt: null },
    },
    include: {
      person: true,
      position: {
        include: {
          service: true,
          event: { include: { appointment: true } },
        },
      },
    },
  });
  const people = new Set<string>();
  const notices = new Map<
    string,
    {
      personId: string;
      email: string;
      title: string;
      attemptIds: string[];
      services: Set<string>;
    }
  >();
  for (const attempt of attempts) {
    await recordAssignmentAnswer(tx, attempt, "CANCELED", now);
    people.add(attempt.personId);
    const { personId, person, position } = attempt;
    const { event, service } = position;
    if (!person.email || person.archivedAt || event.appointment.startsAt <= now)
      continue;
    const key = event.id + ":" + personId;
    const notice = notices.get(key) ?? {
      personId,
      email: person.email,
      title: event.appointment.title,
      attemptIds: [],
      services: new Set<string>(),
    };
    notice.attemptIds.push(attempt.id);
    notice.services.add(service.name);
    notices.set(key, notice);
  }
  for (const {
    personId,
    email,
    title,
    attemptIds,
    services,
  } of notices.values()) {
    const names = [...services].sort().join(", ");
    const single = attemptIds.length === 1;
    await mail.enqueue("service-canceled:" + attemptIds.sort().join(":"), {
      to: email,
      recipientId: personId,
      subject: "Dienst abgesagt: " + names,
      text: single
        ? `Deine Einteilung für „${title}“ wurde aufgehoben.`
        : `Deine Einteilungen für „${title}“ wurden aufgehoben.\n\nDienste: ${names}`,
    });
  }
  return [...people];
}

type Tx = Prisma.TransactionClient;
type Deps = { mail: Mail; config: AppConfig; notifier: Notifier };

function assignmentsTransaction(
  tx: Tx,
  mail: Mail,
): Parameters<typeof reconcileEventAssignments>[1] {
  return {
    async activeAssignments(eventId) {
      const assignments = await tx.assignmentAttempt.findMany({
        where: {
          state: { in: [...activeAssignmentStates] },
          supersededAt: null,
          person: { archivedAt: null },
          position: { eventId, archivedAt: null },
        },
        select: {
          id: true,
          personId: true,
          positionId: true,
          state: true,
          requestedAt: true,
          expiresAt: true,
          reminderAt: true,
          remindedAt: true,
          person: { select: { email: true } },
        },
      });
      return assignments.map(({ person, state, ...assignment }) => ({
        ...assignment,
        pending: state === "REQUESTED",
        email: person.email,
      }));
    },
    expire: (assignment, at) =>
      recordAssignmentAnswer(tx, assignment, "DECLINED", at),
    async updateDeadline(id, expiresAt) {
      await tx.assignmentAttempt.update({ where: { id }, data: { expiresAt } });
    },
    async queueJob(assignmentId, runAt, task) {
      await mail.scheduleReminder(assignmentId, runAt, task);
    },
  };
}

type Accepted = { id: string; positionId: string; personId: string };
type Reconfirmation = { now: Date; expiresAt: Date; reminderAt: Date };

/** A moved commitment cannot be transferred using an offer for the old schedule. */
async function cancelSwaps(tx: Tx, sourceAttemptId: string, now: Date) {
  await tx.swapRequest.updateMany({
    where: {
      sourceAttemptId,
      status: { in: ["OFFERED", "AWAITING_APPROVAL"] },
    },
    data: { status: "CANCELED", decidedAt: now },
  });
  const offers = await tx.swapOffer.findMany({
    where: { swap: { sourceAttemptId } },
    select: { id: true },
  });
  for (const offer of offers)
    await tx.swapOffer.update({
      where: { id: offer.id },
      data: { digest: digest(randomUUID()) },
    });
}

/** Replaces an accepted service by a request to confirm it again. */
async function requestReconfirmation(
  tx: Tx,
  deps: Deps,
  previous: Accepted,
  { now, expiresAt, reminderAt }: Reconfirmation,
) {
  await cancelSwaps(tx, previous.id, now);
  const id = randomUUID();
  await tx.assignmentAttempt.update({
    where: { id: previous.id },
    data: { supersededAt: now },
  });
  await tx.assignmentAttempt.create({
    data: {
      id,
      positionId: previous.positionId,
      personId: previous.personId,
      reconfirm: true,
      digest: digest(serviceResponseToken(deps.config.env.APP_SECRET, id)),
      requestedAt: now,
      expiresAt,
      reminderAt,
    },
  });
  await tx.position.update({
    where: { id: previous.positionId },
    data: { state: "RECONFIRM_PENDING" },
  });
  await noticeRequest(deps.notifier, { id, personId: previous.personId });
  await deps.mail.scheduleReminder(id, expiresAt, "expire");
  if (reminderAt < expiresAt)
    await deps.mail.scheduleReminder(id, reminderAt, "remind");
  return id;
}

/** Asks everyone with an accepted service to confirm the new schedule. */
async function reconfirmAccepted(
  tx: Tx,
  deps: Deps,
  command: ReconcileEventAssignmentsCommand,
) {
  const accepted = await tx.assignmentAttempt.findMany({
    where: {
      state: "ACCEPTED",
      supersededAt: null,
      person: { archivedAt: null },
      position: {
        eventId: command.eventId,
        archivedAt: null,
        state: { in: ["ACCEPTED", "SWAP_PENDING"] },
      },
    },
    select: { id: true, positionId: true, personId: true },
  });
  const settings = await tx.settings.findUnique({
    where: { id: "parish" },
    select: { reminderHours: true },
  });
  const schedule = {
    now: command.now,
    expiresAt: requestDeadline(command.startsAt, command.now),
    reminderAt: new Date(+command.now + hours(settings?.reminderHours ?? 48)),
  };
  const links = new Map<string, string[]>();
  for (const previous of accepted) {
    const id = await requestReconfirmation(tx, deps, previous, schedule);
    links.set(previous.personId, [...(links.get(previous.personId) ?? []), id]);
  }
  return links;
}

async function reconcile(
  tx: Tx,
  deps: Deps,
  command: ReconcileEventAssignmentsCommand,
) {
  const effects = await reconcileEventAssignments(
    command,
    assignmentsTransaction(tx, deps.mail),
  );
  if (!command.reconfirm || command.startsAt <= command.now) return effects;
  const links = await reconfirmAccepted(tx, deps, command);
  return {
    ...effects,
    recipients: effects.recipients.map((recipient) => ({
      ...recipient,
      reconfirmIds: links.get(recipient.personId),
    })),
  };
}

export function createEventAssignmentReconciliation(
  db: Database,
  mail: Mail,
  config: AppConfig,
  notifier: Notifier,
): EventAssignmentReconciliation {
  return (command) =>
    db.joinOwnedWrite("service-planning", async (tx) => {
      if (command.name !== "service-assignments.cancel-event.v1")
        return reconcile(tx, { mail, config, notifier }, command);
      const parsed = parseInput(cancelEventAssignmentsCommand, command);
      const changedPeople = await cancelAssignments(
        tx,
        mail,
        { eventId: parsed.eventId },
        parsed.now,
      );
      return { changedPeople, recipients: [] };
    });
}
