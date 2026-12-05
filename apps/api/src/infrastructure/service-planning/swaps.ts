import { createHmac, randomUUID } from "node:crypto";
import { UseCaseError } from "@gemeinde/foundation";
import {
  swapApproval,
  swapPossible,
  swapResponse,
} from "@gemeinde/backend/service-planning";
import type {
  SwapAnswer,
  SwapView,
} from "@gemeinde/contracts/service-planning";
import type { Prisma } from "@prisma/client";
import { allows, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { AppConfig } from "../../config";
import type { Database, DatabaseReadClient } from "../../database";
import {
  activeEvents,
  eventScheduleInclude,
  eventTarget,
} from "../../event-view";
import type { Mail } from "../../mail";
import type { PersonalServiceUpdates } from "../../personal-service-updates";
import { digest, personLabel, serviceResponseToken } from "../../primitives";
import { verifyWriteActor } from "../../security";
import {
  candidateFilter,
  eligibleMembership,
  findAssignablePosition,
} from "../../service-planning-store";
import type { SwapUseCases } from "../../service-planning-command";

const open = ["OFFERED", "AWAITING_APPROVAL"] as const;
const include = {
  position: {
    include: {
      service: { select: { name: true } },
      event: { include: eventScheduleInclude },
    },
  },
  sourceAttempt: true,
} as const;
type Swap = Prisma.SwapRequestGetPayload<{ include: typeof include }>;
type Tx = Prisma.TransactionClient;
const missing = () =>
  new UseCaseError("not_found", "Der Diensttausch wurde nicht gefunden.");
const forbidden = () =>
  new UseCaseError(
    "forbidden",
    "Für diesen Diensttausch fehlt die Berechtigung.",
  );
const gone = () =>
  new UseCaseError("gone", "Dieses Tauschangebot ist nicht mehr verfügbar.");
const canSwap = (actor: Actor, event: Swap["position"]["event"]) =>
  allows(actor.rights, "service.swap", eventTarget(event));
function view(swap: Swap, canRespond = false): SwapView {
  const {
    position: { service, event },
  } = swap;
  return {
    id: swap.id,
    status: swap.status,
    positionId: swap.positionId,
    serviceName: service.name,
    eventTitle: event.appointment.title,
    startsAt: event.appointment.startsAt.toISOString(),
    canRespond,
  };
}
type SwapPosition = NonNullable<
  Awaited<ReturnType<typeof findAssignablePosition>>
>;
const swapTarget = (
  position: Pick<SwapPosition, "state" | "archivedAt" | "event">,
  attempt: { state: string; supersededAt: Date | null },
) => ({
  attemptState: attempt.state,
  superseded: !!attempt.supersededAt,
  positionState: position.state,
  archived: !!(
    position.archivedAt ||
    position.event.archivedAt ||
    position.event.eventGroup.archivedAt ||
    position.event.appointment.archivedAt
  ),
  startsAt: position.event.appointment.startsAt,
});
const valid = (swap: Swap, now: Date) =>
  swapPossible(swapTarget(swap.position, swap.sourceAttempt), now, "pending");

export function createSwapUseCases(
  db: Database,
  auth: Auth,
  access: Access,
  config: AppConfig,
  mail: Mail,
  updates: PersonalServiceUpdates,
): SwapUseCases {
  const after = (...people: string[]) =>
    db.afterCommit(() => updates.publish(new Set(people)));
  const tokenFor = (id: string) =>
    createHmac("sha256", config.env.APP_SECRET)
      .update("service-swap:" + id)
      .digest("base64url");
  const write = <T>(actor: Actor, work: (tx: Tx) => Promise<T>) => {
    if (actor.simulation) throw forbidden();
    return db.writeOwned(
      "service-planning",
      actor.personId,
      work,
      verifyWriteActor(auth, access, actor),
    );
  };
  async function positionForOwner(
    tx: DatabaseReadClient,
    actor: Actor,
    id: string,
  ) {
    const position = await findAssignablePosition(tx, id);
    if (!position) throw missing();
    if (!canSwap(actor, position.event)) throw forbidden();
    const source = await tx.assignmentAttempt.findFirst({
      where: {
        positionId: id,
        personId: actor.personId,
        state: "ACCEPTED",
        supersededAt: null,
      },
    });
    if (!source) throw forbidden();
    return { position, source };
  }
  async function close(
    tx: Tx,
    swap: Swap,
    status: "DECLINED" | "EXPIRED" | "CANCELED",
    now: Date,
  ) {
    const result = await tx.swapRequest.update({
      where: { id: swap.id },
      data: { status, decidedAt: now },
      include,
    });
    if (
      swap.position.state === "SWAP_PENDING" &&
      swap.sourceAttempt.state === "ACCEPTED" &&
      !swap.sourceAttempt.supersededAt
    )
      await tx.position.update({
        where: { id: swap.positionId },
        data: { state: "ACCEPTED" },
      });
    after(
      swap.offeredById,
      ...(swap.replacementId ? [swap.replacementId] : []),
    );
    return result;
  }
  async function transfer(tx: Tx, swap: Swap, personId: string, now: Date) {
    if (!valid(swap, now)) throw gone();
    if (
      !(await tx.person.findFirst({
        where: { id: personId, ...candidateFilter(swap.position) },
        select: { id: true },
      }))
    )
      throw forbidden();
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
        digest: digest(serviceResponseToken(config.env.APP_SECRET, id)),
      },
    });
    await tx.position.update({
      where: { id: swap.positionId },
      data: { state: "ACCEPTED" },
    });
    const result = await tx.swapRequest.update({
      where: { id: swap.id },
      data: { status: "ACCEPTED", replacementId: personId, decidedAt: now },
      include,
    });
    const people = await tx.person.findMany({
      where: { id: { in: [swap.offeredById, personId] }, archivedAt: null },
      select: { id: true, email: true },
    });
    for (const person of people)
      if (person.email)
        await mail.enqueue(`swap:confirmation:${swap.id}:${person.id}`, {
          to: person.email,
          recipientId: person.id,
          subject: "Diensttausch bestätigt: " + swap.position.service.name,
          text:
            "Der Tausch für „" +
            swap.position.event.appointment.title +
            "“ ist bestätigt.\n\n" +
            new URL("/meine-dienste", config.env.APP_URL).href,
        });
    after(swap.offeredById, personId);
    return result;
  }
  async function respond(
    tx: Tx,
    key: { id: string; actor: Actor } | { token: string },
    answer: SwapAnswer,
  ) {
    const offer = await tx.swapOffer.findUnique({
      where:
        "token" in key
          ? { digest: digest(key.token) }
          : {
              swapId_personId: { swapId: key.id, personId: key.actor.personId },
            },
      include: { swap: { include } },
    });
    if (!offer) throw "token" in key ? gone() : forbidden();
    const swap = offer.swap;
    if ("actor" in key && !canSwap(key.actor, swap.position.event))
      throw forbidden();
    const now = new Date();
    if (
      !swapResponse(
        { ...offer, status: swap.status, expiresAt: swap.expiresAt },
        answer,
        now,
      )
    )
      return view(swap);
    if (
      !valid(swap, now) ||
      !(await tx.membership.findFirst({
        where: {
          personId: offer.personId,
          ...eligibleMembership(swap.position),
          person: { archivedAt: null },
        },
        select: { id: true },
      }))
    )
      throw gone();
    await tx.swapOffer.update({
      where: { id: offer.id },
      data: { answer, answeredAt: now },
    });
    db.attribute(offer.personId);
    if (answer === "ACCEPTED") {
      if (
        !(await tx.person.findFirst({
          where: { id: offer.personId, ...candidateFilter(swap.position) },
          select: { id: true },
        }))
      )
        throw forbidden();
      if (!swap.needsApproval)
        return view(await transfer(tx, swap, offer.personId, now));
      const waiting = await tx.swapRequest.update({
        where: { id: swap.id },
        data: { status: "AWAITING_APPROVAL", replacementId: offer.personId },
        include,
      });
      after(swap.offeredById, offer.personId);
      return view(waiting);
    }
    const waiting = await tx.swapOffer.count({
      where: { swapId: swap.id, answer: null },
    });
    after(offer.personId);
    return view(waiting ? swap : await close(tx, swap, "DECLINED", now));
  }
  return {
    candidates: async (actor, id) => {
      const tx = db.readClient("service-planning");
      const { position, source } = await positionForOwner(tx, actor, id);
      if (!swapPossible(swapTarget(position, source), new Date())) return [];
      const people = await tx.person.findMany({
        where: { ...candidateFilter(position), id: { not: actor.personId } },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      });
      return people.map(personLabel);
    },
    propose: (actor, id, personId) =>
      write(actor, async (tx) => {
        const { position, source } = await positionForOwner(tx, actor, id);
        const now = new Date();
        if (!swapPossible(swapTarget(position, source), now))
          throw new UseCaseError(
            "conflict",
            "Für diesen Dienst ist derzeit kein Tausch möglich.",
          );
        const people = await tx.person.findMany({
          where: {
            ...candidateFilter(position),
            id: personId ?? { not: actor.personId },
          },
          select: { id: true, email: true },
        });
        if (!people.length || personId === actor.personId) throw forbidden();
        const expiresAt = new Date(
          Math.min(+position.event.appointment.startsAt, +now + 7 * 86400000),
        );
        const swap = await tx.swapRequest.create({
          data: {
            positionId: id,
            sourceAttemptId: source.id,
            offeredById: actor.personId,
            proposedPersonId: personId,
            needsApproval: position.event.eventGroup.swapNeedsApproval,
            expiresAt,
          },
          include,
        });
        await tx.position.update({
          where: { id },
          data: { state: "SWAP_PENDING" },
        });
        for (const person of people) {
          const offerId = randomUUID();
          const token = tokenFor(offerId);
          await tx.swapOffer.create({
            data: {
              id: offerId,
              swapId: swap.id,
              personId: person.id,
              digest: digest(token),
            },
          });
          if (person.email)
            await mail.enqueue(`swap:offer:${offerId}`, {
              to: person.email,
              recipientId: person.id,
              subject: "Diensttausch: " + position.service.name,
              text:
                "Kannst du den Dienst für „" +
                position.event.appointment.title +
                "“ übernehmen?\n\n" +
                mail.link("/tausch-antwort", token),
            });
        }
        await mail.scheduleSwap(swap.id, expiresAt);
        after(actor.personId, ...people.map(({ id }) => id));
        return view(swap);
      }),
    respond: (actor, id, answer) =>
      write(actor, (tx) => respond(tx, { id, actor }, answer)),
    respondLink: (token, answer) =>
      db.writeOwned("service-planning", null, (tx) =>
        respond(tx, { token }, answer),
      ),
    async previewLink(token) {
      const offer = await db
        .readClient("service-planning")
        .swapOffer.findUnique({
          where: { digest: digest(token) },
          include: { swap: { include } },
        });
      const now = new Date();
      if (
        !offer ||
        offer.swap.expiresAt <= now ||
        (!offer.answer && !valid(offer.swap, now))
      )
        throw gone();
      return view(offer.swap, !offer.answer && offer.swap.status === "OFFERED");
    },
    approve: (actor, id, approve) =>
      write(actor, async (tx) => {
        const swap = await tx.swapRequest.findUnique({
          where: { id },
          include,
        });
        if (!swap) throw missing();
        if (
          !allows(
            actor.rights,
            "service.assign",
            eventTarget(swap.position.event),
          )
        )
          throw forbidden();
        const now = new Date();
        if (!swapApproval(swap.status, approve, swap.expiresAt, now))
          return view(swap);
        return view(
          approve && swap.replacementId
            ? await transfer(tx, swap, swap.replacementId, now)
            : await close(tx, swap, "DECLINED", now),
        );
      }),
    async mine(actor) {
      const swaps = await db
        .readClient("service-planning")
        .swapRequest.findMany({
          where: {
            expiresAt: { gt: new Date() },
            status: { in: [...open] },
            position: { event: activeEvents, archivedAt: null },
            OR: [
              { offeredById: actor.personId },
              { offers: { some: { personId: actor.personId, answer: null } } },
              { replacementId: actor.personId },
            ],
          },
          include,
          orderBy: { createdAt: "desc" },
        });
      return swaps
        .filter((swap) => canSwap(actor, swap.position.event))
        .map((swap) =>
          view(
            swap,
            swap.offeredById !== actor.personId && swap.status === "OFFERED",
          ),
        );
    },
    async pending(actor, id) {
      const tx = db.readClient("service-planning");
      const event = await tx.event.findFirst({
        where: { id, ...activeEvents },
        include: eventScheduleInclude,
      });
      if (!event) throw missing();
      if (!allows(actor.rights, "service.assign", eventTarget(event)))
        throw forbidden();
      return (
        await tx.swapRequest.findMany({
          where: {
            position: { eventId: id, archivedAt: null },
            status: "AWAITING_APPROVAL",
            expiresAt: { gt: new Date() },
          },
          include,
        })
      ).map((row) => view(row));
    },
    async expire(id) {
      await db.writeOwned("service-planning", null, async (tx) => {
        const swap = await tx.swapRequest.findUnique({
          where: { id },
          include,
        });
        const now = new Date();
        if (
          swap &&
          open.some((state) => state === swap.status) &&
          swap.expiresAt <= now
        )
          await close(tx, swap, "EXPIRED", now);
      });
    },
  };
}
