import { createHmac, randomUUID } from "node:crypto";
import type {
  SwapPerson,
  SwapTransaction,
} from "@gemeinde/backend/service-planning";
import type { Prisma } from "@prisma/client";
import type { AppConfig } from "../../config";
import type { Database } from "../../database";
import type { Mail } from "../../mail";
import { swapOfferMail } from "../../mail-kinds";
import type { PersonalServiceUpdates } from "../../personal-service-updates";
import { digest, serviceResponseToken } from "../../primitives";
import { reader } from "./swap-reader";
import { swapInclude, swapState, type Swap, type SwapRow } from "./swap-state";

type Tx = Prisma.TransactionClient;
export interface SwapDeps {
  readonly db: Database;
  readonly config: AppConfig;
  readonly mail: Mail;
  readonly updates: PersonalServiceUpdates;
}

const tokenFor = (deps: SwapDeps, id: string) =>
  createHmac("sha256", deps.config.env.APP_SECRET)
    .update("service-swap:" + id)
    .digest("base64url");

/** Creates the offer for one candidate and mails the answer link. */
async function offer(tx: Tx, deps: SwapDeps, swap: Swap, person: SwapPerson) {
  const id = randomUUID();
  const token = tokenFor(deps, id);
  await tx.swapOffer.create({
    data: { id, swapId: swap.id, personId: person.id, digest: digest(token) },
  });
  if (!person.email) return;
  const { position } = swap.row;
  await deps.mail.enqueue(swapOfferMail.key({ offerId: id }), {
    to: person.email,
    recipientId: person.id,
    subject: "Diensttausch: " + position.service.name,
    text:
      "Kannst du den Dienst für „" +
      position.event.appointment.title +
      "“ übernehmen?\n\n" +
      deps.mail.link("/tausch-antwort", token),
  });
}

/** Ends the source assignment and gives the position to the replacement. */
async function transferAssignment(
  tx: Tx,
  deps: SwapDeps,
  swap: Swap,
  move: { personId: string; now: Date },
) {
  const { personId, now } = move;
  await tx.assignmentAttempt.update({
    where: { id: swap.sourceAttemptId },
    data: { supersededAt: now },
  });
  const id = randomUUID();
  await tx.assignmentAttempt.create({
    data: {
      id,
      positionId: swap.positionId,
      personId,
      state: "ACCEPTED",
      requestedAt: now,
      answeredAt: now,
      expiresAt: swap.expiresAt,
      reminderAt: swap.expiresAt,
      digest: digest(serviceResponseToken(deps.config.env.APP_SECRET, id)),
    },
  });
}

async function confirmTransfer(
  tx: Tx,
  deps: SwapDeps,
  swap: Swap,
  personIds: string[],
) {
  const people = await tx.person.findMany({
    where: { id: { in: personIds }, archivedAt: null },
    select: { id: true, email: true },
  });
  const { position } = swap.row;
  for (const person of people)
    if (person.email)
      await deps.mail.enqueue(`swap:confirmation:${swap.id}:${person.id}`, {
        to: person.email,
        recipientId: person.id,
        subject: "Diensttausch bestätigt: " + position.service.name,
        text:
          "Der Tausch für „" +
          position.event.appointment.title +
          "“ ist bestätigt.\n\n" +
          new URL("/meine-dienste", deps.config.env.APP_URL).href,
      });
}

export function swapTransaction(tx: Tx, deps: SwapDeps): SwapTransaction<Swap> {
  const update = async (
    id: string,
    data: Prisma.SwapRequestUncheckedUpdateInput,
  ) =>
    swapState(
      await tx.swapRequest.update({
        where: { id },
        data,
        include: swapInclude,
      }),
    );
  return {
    ...reader(tx),
    createSwap: async (input) =>
      swapState(
        await tx.swapRequest.create({ data: input, include: swapInclude }),
      ),
    async setPositionState(id, state) {
      await tx.position.update({ where: { id }, data: { state } });
    },
    offer: (swap, person) => offer(tx, deps, swap, person),
    scheduleExpiry: (swapId, at) => deps.mail.scheduleSwap(swapId, at),
    async answerOffer(id, answer, answeredAt) {
      await tx.swapOffer.update({
        where: { id },
        data: { answer, answeredAt },
      });
    },
    updateSwap: (id, data) =>
      update(id, {
        status: data.status as SwapRow["status"],
        replacementId: data.replacementId,
        decidedAt: data.decidedAt,
      }),
    transferAssignment: (swap, personId, now) =>
      transferAssignment(tx, deps, swap, { personId, now }),
    confirmTransfer: (swap, personIds) =>
      confirmTransfer(tx, deps, swap, personIds),
    attribute: (personId) => deps.db.attribute(personId),
    notify: (...people) =>
      deps.db.afterCommit(() => deps.updates.publish(new Set(people))),
  };
}
