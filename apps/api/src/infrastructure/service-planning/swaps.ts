import { createHmac, randomUUID } from "node:crypto";
import {
  approveSwap,
  expireSwap,
  listMySwaps,
  listSwapCandidates,
  listSwapsAwaitingApproval,
  previewSwapLink,
  proposeSwap,
  respondToSwap,
  type SwapActor,
  type SwapPerson,
  type SwapPort,
  type SwapReader,
  type SwapState,
  type SwapTransaction,
} from "@gemeinde/backend/service-planning";
import type { SwapView } from "@gemeinde/contracts/service-planning";
import type { Prisma } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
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
import { swapOfferMail } from "../../mail-kinds";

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
type Row = Prisma.SwapRequestGetPayload<{ include: typeof include }>;
type Swap = SwapState & { row: Row };
type Tx = Prisma.TransactionClient;
type PositionRow = NonNullable<
  Awaited<ReturnType<typeof findAssignablePosition>>
>;

const facts = (
  position: Pick<PositionRow, "state" | "archivedAt" | "event">,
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
const swapState = (row: Row): Swap => ({
  id: row.id,
  status: row.status,
  positionId: row.positionId,
  offeredById: row.offeredById,
  replacementId: row.replacementId,
  needsApproval: row.needsApproval,
  expiresAt: row.expiresAt,
  sourceAttemptId: row.sourceAttemptId,
  target: eventTarget(row.position.event),
  facts: facts(row.position, row.sourceAttempt),
  row,
});
function view({ row }: Swap, canRespond = false): SwapView {
  const { service, event } = row.position;
  return {
    id: row.id,
    status: row.status,
    positionId: row.positionId,
    serviceName: service.name,
    eventTitle: event.appointment.title,
    startsAt: event.appointment.startsAt.toISOString(),
    canRespond,
  };
}
const swapActor = (actor: Actor): SwapActor => ({
  ...principal(actor),
  personId: actor.personId,
});

type Candidate = SwapPerson & { firstName: string; lastName: string };
const positionInclude = {
  service: { select: { name: true } },
  event: { include: eventScheduleInclude },
} as const;

function reader(client: DatabaseReadClient): SwapReader<Swap, Candidate> {
  const position = (id: string) => findAssignablePosition(client, id);
  /** The position regardless of archiving; the swap rule judges that. */
  const anyPosition = (id: string) =>
    client.position.findUnique({ where: { id }, include: positionInclude });
  return {
    async ownPosition(id, personId) {
      const found = await position(id);
      if (!found) return null;
      const source = await client.assignmentAttempt.findFirst({
        where: {
          positionId: id,
          personId,
          state: "ACCEPTED",
          supersededAt: null,
        },
      });
      return {
        target: eventTarget(found.event),
        facts: facts(found, source ?? { state: "NONE", supersededAt: null }),
        startsAt: found.event.appointment.startsAt,
        needsApproval: found.event.eventGroup.swapNeedsApproval,
        sourceAttemptId: source?.id ?? null,
      };
    },
    async candidates(id, { only, exclude }) {
      const found = await position(id);
      if (!found) return [];
      return client.person.findMany({
        where: {
          ...candidateFilter(found),
          id: only ?? { not: exclude },
        },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        select: { id: true, email: true, firstName: true, lastName: true },
      });
    },
    async isCandidate(id, personId) {
      const found = await anyPosition(id);
      return (
        !!found &&
        !!(await client.person.findFirst({
          where: { id: personId, ...candidateFilter(found) },
          select: { id: true },
        }))
      );
    },
    async isEligibleMember(id, personId) {
      const found = await anyPosition(id);
      return (
        !!found &&
        !!(await client.membership.findFirst({
          where: {
            personId,
            ...eligibleMembership(found),
            person: { archivedAt: null },
          },
          select: { id: true },
        }))
      );
    },
    async loadSwap(id) {
      const row = await client.swapRequest.findUnique({
        where: { id },
        include,
      });
      return row && swapState(row);
    },
    async loadOffer(key) {
      const offer = await client.swapOffer.findUnique({
        where:
          "token" in key
            ? { digest: digest(key.token) }
            : { swapId_personId: key },
        include: { swap: { include } },
      });
      return (
        offer && {
          id: offer.id,
          personId: offer.personId,
          answer: offer.answer,
          swap: swapState(offer.swap),
        }
      );
    },
    openOffers: (swapId) =>
      client.swapOffer.count({ where: { swapId, answer: null } }),
    async involving(personId, now) {
      const rows = await client.swapRequest.findMany({
        where: {
          expiresAt: { gt: now },
          status: { in: [...open] },
          position: { event: activeEvents, archivedAt: null },
          OR: [
            { offeredById: personId },
            { offers: { some: { personId, answer: null } } },
            { replacementId: personId },
          ],
        },
        include,
        orderBy: { createdAt: "desc" },
      });
      return rows.map(swapState);
    },
    async eventTarget(id) {
      const event = await client.event.findFirst({
        where: { id, ...activeEvents },
        include: eventScheduleInclude,
      });
      return event && eventTarget(event);
    },
    async awaitingApproval(eventId, now) {
      const rows = await client.swapRequest.findMany({
        where: {
          position: { eventId, archivedAt: null },
          status: "AWAITING_APPROVAL",
          expiresAt: { gt: now },
        },
        include,
      });
      return rows.map(swapState);
    },
  };
}

export function createSwapUseCases(
  db: Database,
  auth: Auth,
  access: Access,
  config: AppConfig,
  mail: Mail,
  updates: PersonalServiceUpdates,
): SwapUseCases {
  const tokenFor = (id: string) =>
    createHmac("sha256", config.env.APP_SECRET)
      .update("service-swap:" + id)
      .digest("base64url");

  function transaction(tx: Tx): SwapTransaction<Swap> {
    const update = async (
      id: string,
      data: Prisma.SwapRequestUncheckedUpdateInput,
    ) =>
      swapState(await tx.swapRequest.update({ where: { id }, data, include }));
    return {
      ...reader(tx),
      async createSwap(input) {
        return swapState(await tx.swapRequest.create({ data: input, include }));
      },
      async setPositionState(id, state) {
        await tx.position.update({ where: { id }, data: { state } });
      },
      async offer(swap, person) {
        const id = randomUUID();
        const token = tokenFor(id);
        await tx.swapOffer.create({
          data: {
            id,
            swapId: swap.id,
            personId: person.id,
            digest: digest(token),
          },
        });
        if (person.email)
          await mail.enqueue(swapOfferMail.key({ offerId: id }), {
            to: person.email,
            recipientId: person.id,
            subject: "Diensttausch: " + swap.row.position.service.name,
            text:
              "Kannst du den Dienst für „" +
              swap.row.position.event.appointment.title +
              "“ übernehmen?\n\n" +
              mail.link("/tausch-antwort", token),
          });
      },
      scheduleExpiry: (swapId, at) => mail.scheduleSwap(swapId, at),
      async answerOffer(id, answer, answeredAt) {
        await tx.swapOffer.update({
          where: { id },
          data: { answer, answeredAt },
        });
      },
      updateSwap: (id, data) =>
        update(id, {
          status: data.status as Row["status"],
          replacementId: data.replacementId,
          decidedAt: data.decidedAt,
        }),
      async transferAssignment(swap, personId, now) {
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
      },
      async confirmTransfer(swap, personIds) {
        const people = await tx.person.findMany({
          where: { id: { in: personIds }, archivedAt: null },
          select: { id: true, email: true },
        });
        for (const person of people)
          if (person.email)
            await mail.enqueue(`swap:confirmation:${swap.id}:${person.id}`, {
              to: person.email,
              recipientId: person.id,
              subject:
                "Diensttausch bestätigt: " + swap.row.position.service.name,
              text:
                "Der Tausch für „" +
                swap.row.position.event.appointment.title +
                "“ ist bestätigt.\n\n" +
                new URL("/meine-dienste", config.env.APP_URL).href,
            });
      },
      attribute: (personId) => db.attribute(personId),
      notify: (...people) =>
        db.afterCommit(() => updates.publish(new Set(people))),
    };
  }

  const now = () => new Date();
  const read = <T>(work: (reader: SwapReader<Swap, Candidate>) => Promise<T>) =>
    work(reader(db.readClient("service-planning")));
  const port = (actor: Actor | null): SwapPort<Swap> => ({
    now,
    read,
    inTransaction: (work) =>
      db.writeOwned(
        "service-planning",
        actor?.personId ?? null,
        (tx) => work(transaction(tx)),
        actor ? verifyWriteActor(auth, access, actor) : undefined,
      ),
  });

  return {
    async candidates(actor, id) {
      const people = await listSwapCandidates(swapActor(actor), id, {
        now,
        read,
      });
      return people.map(personLabel);
    },
    propose: async (actor, id, personId) =>
      view(await proposeSwap(swapActor(actor), id, personId, port(actor))),
    respond: async (actor, swapId, answer) =>
      view(
        await respondToSwap(
          { swapId, actor: swapActor(actor) },
          answer,
          port(actor),
        ),
      ),
    respondLink: async (token, answer) =>
      view(await respondToSwap({ token }, answer, port(null))),
    async previewLink(token) {
      const { swap, canRespond } = await previewSwapLink(token, { now, read });
      return view(swap, canRespond);
    },
    approve: async (actor, swapId, approve) =>
      view(await approveSwap(swapActor(actor), swapId, approve, port(actor))),
    mine: async (actor) =>
      (await listMySwaps(swapActor(actor), { now, read })).map(
        ({ swap, canRespond }) => view(swap, canRespond),
      ),
    pending: async (actor, id) =>
      (
        await listSwapsAwaitingApproval(swapActor(actor), id, { now, read })
      ).map((swap) => view(swap)),
    expire: (id) => expireSwap(id, port(null)),
  };
}

/** A swap offer is mailed while it is unanswered and the swap still open. */
export function registerSwapMailCheck(db: Database, mail: Mail) {
  mail.registerDeliveryCheck(
    swapOfferMail,
    async ({ offerId }, { to }, now) =>
      !!(await db.readClient("service-planning").swapOffer.findFirst({
        where: {
          id: offerId,
          answer: null,
          person: { archivedAt: null, email: to },
          swap: {
            status: "OFFERED",
            expiresAt: { gt: now },
            position: {
              state: "SWAP_PENDING",
              archivedAt: null,
              event: {
                archivedAt: null,
                eventGroup: { archivedAt: null },
                appointment: { archivedAt: null, startsAt: { gt: now } },
              },
            },
          },
        },
        select: { id: true },
      })),
  );
}
