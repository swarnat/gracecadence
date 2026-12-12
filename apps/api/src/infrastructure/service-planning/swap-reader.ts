import type { SwapReader } from "@gemeinde/backend/service-planning";
import type { DatabaseReadClient } from "../../database";
import {
  activeEvents,
  eventScheduleInclude,
  eventTarget,
} from "../../event-view";
import { digest } from "../../primitives";
import {
  candidateFilter,
  eligibleMembership,
  findAssignablePosition,
} from "../../service-planning-store";
import {
  facts,
  openSwapStates,
  positionInclude,
  swapInclude,
  swapState,
  type Candidate,
  type Swap,
} from "./swap-state";

type Reader = SwapReader<Swap, Candidate>;

/** Reads of the position a swap is about and of its candidates. */
function positionReader(
  client: DatabaseReadClient,
): Pick<
  Reader,
  "ownPosition" | "candidates" | "isCandidate" | "isEligibleMember"
> {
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
  };
}

/** Reads of swaps and their offers. */
function swapReader(
  client: DatabaseReadClient,
): Omit<
  Reader,
  "ownPosition" | "candidates" | "isCandidate" | "isEligibleMember"
> {
  return {
    async loadSwap(id) {
      const row = await client.swapRequest.findUnique({
        where: { id },
        include: swapInclude,
      });
      return row && swapState(row);
    },
    async loadOffer(key) {
      const offer = await client.swapOffer.findUnique({
        where:
          "token" in key
            ? { digest: digest(key.token) }
            : { swapId_personId: key },
        include: { swap: { include: swapInclude } },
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
          status: { in: [...openSwapStates] },
          position: { event: activeEvents, archivedAt: null },
          OR: [
            { offeredById: personId },
            { offers: { some: { personId, answer: null } } },
            { replacementId: personId },
          ],
        },
        include: swapInclude,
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
        include: swapInclude,
      });
      return rows.map(swapState);
    },
  };
}

export function reader(client: DatabaseReadClient): Reader {
  return { ...positionReader(client), ...swapReader(client) };
}
