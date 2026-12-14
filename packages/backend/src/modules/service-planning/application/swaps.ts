import {
  assertWritable,
  days,
  requireAllowed,
  UseCaseError,
} from "@gemeinde/foundation";
import {
  swapApproval,
  swapPossible,
  swapResponse,
  type SwapTarget,
} from "../domain/swap.js";

type Answer = "ACCEPTED" | "DECLINED";
type EventTarget = { eventGroupId: string; campusId: string };
type Permission = "service.swap" | "service.assign";
const serviceSwap: Permission = "service.swap";
export type SwapActor = {
  personId: string;
  simulation: boolean;
  allows(permission: Permission, target?: EventTarget): boolean;
};

/** An accepted position of the acting person, as seen when offering a swap. */
export type OwnPosition = {
  target: EventTarget;
  facts: SwapTarget;
  startsAt: Date;
  needsApproval: boolean;
  /** The person's current accepted assignment; null if it is not theirs. */
  sourceAttemptId: string | null;
};

export type SwapState = {
  id: string;
  status: string;
  positionId: string;
  offeredById: string;
  replacementId: string | null;
  needsApproval: boolean;
  expiresAt: Date;
  sourceAttemptId: string;
  target: EventTarget;
  /** The swap's position and source assignment. */
  facts: SwapTarget;
};
export type OfferState<Swap extends SwapState> = {
  id: string;
  personId: string;
  answer: Answer | null;
  swap: Swap;
};
export type SwapPerson = { id: string; email: string | null };
type Person = SwapPerson;

export interface SwapReader<
  Swap extends SwapState,
  Candidate extends Person = Person,
> {
  ownPosition(
    positionId: string,
    personId: string,
  ): Promise<OwnPosition | null>;
  /** People of the position's team who could take it over. */
  candidates(
    positionId: string,
    filter: { only: string | null; exclude: string },
  ): Promise<Candidate[]>;
  isCandidate(positionId: string, personId: string): Promise<boolean>;
  isEligibleMember(positionId: string, personId: string): Promise<boolean>;
  loadSwap(id: string): Promise<Swap | null>;
  loadOffer(
    key: { token: string } | { swapId: string; personId: string },
  ): Promise<OfferState<Swap> | null>;
  openOffers(swapId: string): Promise<number>;
  /** Open swaps the person offered, was offered or takes over. */
  involving(personId: string, now: Date): Promise<Swap[]>;
  eventTarget(eventId: string): Promise<EventTarget | null>;
  awaitingApproval(eventId: string, now: Date): Promise<Swap[]>;
}

export interface SwapTransaction<
  Swap extends SwapState,
> extends SwapReader<Swap> {
  createSwap(input: {
    positionId: string;
    sourceAttemptId: string;
    offeredById: string;
    proposedPersonId: string | null;
    needsApproval: boolean;
    expiresAt: Date;
  }): Promise<Swap>;
  setPositionState(
    positionId: string,
    state: "ACCEPTED" | "SWAP_PENDING",
  ): Promise<void>;
  /** Creates the offer and sends its answer link. */
  offer(swap: Swap, person: Person): Promise<void>;
  scheduleExpiry(swapId: string, at: Date): Promise<void>;
  answerOffer(offerId: string, answer: Answer, at: Date): Promise<void>;
  updateSwap(
    id: string,
    data: { status: string; replacementId?: string; decidedAt?: Date },
  ): Promise<Swap>;
  /** Hands the position from the source assignment to the replacement. */
  transferAssignment(swap: Swap, personId: string, at: Date): Promise<void>;
  confirmTransfer(swap: Swap, personIds: string[]): Promise<void>;
  /** Marks whose answer changed data, for the audit trail. */
  attribute(personId: string): void;
  /** Tells the people involved that their services changed, after commit. */
  notify(...personIds: string[]): void;
}

export type SwapReadPort<
  Swap extends SwapState,
  Candidate extends Person = Person,
> = {
  now(): Date;
  read<T>(
    work: (reader: SwapReader<Swap, Candidate>) => Promise<T>,
  ): Promise<T>;
};
export type SwapPort<Swap extends SwapState> = SwapReadPort<Swap> & {
  inTransaction<T>(work: (tx: SwapTransaction<Swap>) => Promise<T>): Promise<T>;
};

const swapWindow = days(7);
const swapMissing = "Der Diensttausch wurde nicht gefunden.";
const swapForbidden = "Für diesen Diensttausch fehlt die Berechtigung.";
const gone = () =>
  new UseCaseError("gone", "Dieses Tauschangebot ist nicht mehr verfügbar.");
const openStates = ["OFFERED", "AWAITING_APPROVAL"];

async function ownPosition<Swap extends SwapState, Candidate extends Person>(
  tx: SwapReader<Swap, Candidate>,
  actor: SwapActor,
  positionId: string,
) {
  const position = await tx.ownPosition(positionId, actor.personId);
  if (!position) throw UseCaseError.notFound(swapMissing);
  requireAllowed(actor.allows(serviceSwap, position.target), swapForbidden);
  if (!position.sourceAttemptId) throw UseCaseError.forbidden(swapForbidden);
  return { ...position, sourceAttemptId: position.sourceAttemptId };
}

/** People the acting person could offer their service to. */
export async function listSwapCandidates<
  Swap extends SwapState,
  Candidate extends Person,
>(actor: SwapActor, positionId: string, port: SwapReadPort<Swap, Candidate>) {
  return port.read(async (tx) => {
    const position = await ownPosition(tx, actor, positionId);
    if (!swapPossible(position.facts, port.now())) return [];
    return tx.candidates(positionId, { only: null, exclude: actor.personId });
  });
}

/**
 * Offers an accepted service to one person or to the whole team. The offer
 * runs for a week at most and never past the start of the event.
 */
export async function proposeSwap<Swap extends SwapState>(
  actor: SwapActor,
  positionId: string,
  personId: string | null,
  port: SwapPort<Swap>,
) {
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const position = await ownPosition(tx, actor, positionId);
    const now = port.now();
    if (!swapPossible(position.facts, now))
      throw UseCaseError.conflict(
        "Für diesen Dienst ist derzeit kein Tausch möglich.",
      );
    requireAllowed(personId !== actor.personId, swapForbidden);
    const people = await tx.candidates(positionId, {
      only: personId,
      exclude: actor.personId,
    });
    if (!people.length) throw UseCaseError.forbidden(swapForbidden);
    const expiresAt = new Date(Math.min(+position.startsAt, +now + swapWindow));
    const swap = await tx.createSwap({
      positionId,
      sourceAttemptId: position.sourceAttemptId,
      offeredById: actor.personId,
      proposedPersonId: personId,
      needsApproval: position.needsApproval,
      expiresAt,
    });
    await tx.setPositionState(positionId, "SWAP_PENDING");
    for (const person of people) await tx.offer(swap, person);
    await tx.scheduleExpiry(swap.id, expiresAt);
    tx.notify(actor.personId, ...people.map(({ id }) => id));
    return swap;
  });
}

async function close<Swap extends SwapState>(
  tx: SwapTransaction<Swap>,
  swap: Swap,
  status: "DECLINED" | "EXPIRED" | "CANCELED",
  now: Date,
) {
  const closed = await tx.updateSwap(swap.id, { status, decidedAt: now });
  // Only a swap that still holds the position gives it back to its owner.
  const { facts } = swap;
  if (
    facts.positionState === "SWAP_PENDING" &&
    facts.attemptState === "ACCEPTED" &&
    !facts.superseded
  )
    await tx.setPositionState(swap.positionId, "ACCEPTED");
  tx.notify(
    swap.offeredById,
    ...(swap.replacementId ? [swap.replacementId] : []),
  );
  return closed;
}

async function transfer<Swap extends SwapState>(
  tx: SwapTransaction<Swap>,
  swap: Swap,
  personId: string,
  now: Date,
) {
  if (!swapPossible(swap.facts, now, "pending")) throw gone();
  requireAllowed(
    await tx.isCandidate(swap.positionId, personId),
    swapForbidden,
  );
  await tx.transferAssignment(swap, personId, now);
  await tx.setPositionState(swap.positionId, "ACCEPTED");
  const done = await tx.updateSwap(swap.id, {
    status: "ACCEPTED",
    replacementId: personId,
    decidedAt: now,
  });
  await tx.confirmTransfer(swap, [swap.offeredById, personId]);
  tx.notify(swap.offeredById, personId);
  return done;
}

/**
 * Answers an offer, signed in or through the link from the offer mail. The
 * first acceptance takes the service over, or waits for the leaders'
 * approval when the event group asks for it. When everyone declined, the
 * swap closes and the service stays with the person who offered it.
 */
export async function respondToSwap<Swap extends SwapState>(
  key: { swapId: string; actor: SwapActor } | { token: string },
  answer: Answer,
  port: SwapPort<Swap>,
) {
  if ("actor" in key) assertWritable(key.actor);
  return port.inTransaction(async (tx) => {
    const offer = await tx.loadOffer(
      "token" in key
        ? { token: key.token }
        : { swapId: key.swapId, personId: key.actor.personId },
    );
    if (!offer)
      throw "token" in key ? gone() : UseCaseError.forbidden(swapForbidden);
    const { swap } = offer;
    if ("actor" in key && !key.actor.allows(serviceSwap, swap.target))
      throw UseCaseError.forbidden(swapForbidden);
    const now = port.now();
    if (
      !swapResponse(
        { ...offer, status: swap.status, expiresAt: swap.expiresAt },
        answer,
        now,
      )
    )
      return swap;
    if (
      !swapPossible(swap.facts, now, "pending") ||
      !(await tx.isEligibleMember(swap.positionId, offer.personId))
    )
      throw gone();
    await tx.answerOffer(offer.id, answer, now);
    tx.attribute(offer.personId);
    if (answer === "ACCEPTED") {
      if (!(await tx.isCandidate(swap.positionId, offer.personId)))
        throw UseCaseError.forbidden(swapForbidden);
      if (!swap.needsApproval) return transfer(tx, swap, offer.personId, now);
      const waiting = await tx.updateSwap(swap.id, {
        status: "AWAITING_APPROVAL",
        replacementId: offer.personId,
      });
      tx.notify(swap.offeredById, offer.personId);
      return waiting;
    }
    tx.notify(offer.personId);
    return (await tx.openOffers(swap.id))
      ? swap
      : close(tx, swap, "DECLINED", now);
  });
}

/** Shows an offer from its mail link while it can still be answered. */
export async function previewSwapLink<Swap extends SwapState>(
  token: string,
  port: SwapReadPort<Swap>,
) {
  return port.read(async (tx) => {
    const offer = await tx.loadOffer({ token });
    const now = port.now();
    if (
      !offer ||
      offer.swap.expiresAt <= now ||
      (!offer.answer && !swapPossible(offer.swap.facts, now, "pending"))
    )
      throw gone();
    return {
      swap: offer.swap,
      canRespond: !offer.answer && offer.swap.status === "OFFERED",
    };
  });
}

/** Leaders with `service.assign` approve or decline an accepted swap. */
export async function approveSwap<Swap extends SwapState>(
  actor: SwapActor,
  swapId: string,
  approve: boolean,
  port: SwapPort<Swap>,
) {
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const swap = await tx.loadSwap(swapId);
    if (!swap) throw UseCaseError.notFound(swapMissing);
    requireAllowed(actor.allows("service.assign", swap.target), swapForbidden);
    const now = port.now();
    if (!swapApproval(swap.status, approve, swap.expiresAt, now)) return swap;
    return approve && swap.replacementId
      ? transfer(tx, swap, swap.replacementId, now)
      : close(tx, swap, "DECLINED", now);
  });
}

/** Closes a swap nobody took in time; the service stays with its owner. */
export async function expireSwap<Swap extends SwapState>(
  swapId: string,
  port: SwapPort<Swap>,
) {
  await port.inTransaction(async (tx) => {
    const swap = await tx.loadSwap(swapId);
    const now = port.now();
    if (swap && openStates.includes(swap.status) && swap.expiresAt <= now)
      await close(tx, swap, "EXPIRED", now);
  });
}

/** Open swaps of the acting person, for "Meine Dienste". */
export async function listMySwaps<Swap extends SwapState>(
  actor: SwapActor,
  port: SwapReadPort<Swap>,
) {
  return port.read(async (tx) =>
    (await tx.involving(actor.personId, port.now()))
      .filter((swap) => actor.allows(serviceSwap, swap.target))
      .map((swap) => ({
        swap,
        canRespond:
          swap.offeredById !== actor.personId && swap.status === "OFFERED",
      })),
  );
}

/** Swaps of an event that wait for the leaders' approval. */
export async function listSwapsAwaitingApproval<Swap extends SwapState>(
  actor: SwapActor,
  eventId: string,
  port: SwapReadPort<Swap>,
) {
  return port.read(async (tx) => {
    const target = await tx.eventTarget(eventId);
    if (!target) throw UseCaseError.notFound(swapMissing);
    requireAllowed(actor.allows("service.assign", target), swapForbidden);
    return tx.awaitingApproval(eventId, port.now());
  });
}
