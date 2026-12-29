import type { Prisma } from "@prisma/client";
import type { Database } from "../../database";
import { activeAssignmentStates } from "../../service-assignment-record";
import { openSwapStates } from "./swap-state";

type Tx = Prisma.TransactionClient;

/** Ends swaps with the people; a pending service stays with its owner. */
async function eraseSwaps(tx: Tx, personIds: string[], attemptIds: string[]) {
  const theirs = { in: personIds };
  const own: Prisma.SwapRequestWhereInput = {
    OR: [{ offeredById: theirs }, { sourceAttemptId: { in: attemptIds } }],
  };
  const open: Prisma.SwapRequestWhereInput = {
    status: { in: [...openSwapStates] },
    OR: [own, { replacementId: theirs }],
  };
  await tx.position.updateMany({
    where: { state: "SWAP_PENDING", swaps: { some: open } },
    data: { state: "ACCEPTED" },
  });
  await tx.swapRequest.updateMany({
    where: open,
    data: { status: "CANCELED", decidedAt: new Date() },
  });
  await tx.swapOffer.deleteMany({
    where: { OR: [{ personId: theirs }, { swap: own }] },
  });
  await tx.swapRequest.deleteMany({ where: own });
  await tx.swapRequest.updateMany({
    where: { replacementId: theirs },
    data: { replacementId: null },
  });
  await tx.swapRequest.updateMany({
    where: { proposedPersonId: theirs },
    data: { proposedPersonId: null },
  });
}

/** Deletes services, absences and preferences; positions become open. */
export const createServiceErasure = (db: Database) => (personIds: string[]) =>
  db.joinOwnedWrite("service-planning", async (tx) => {
    const own = { personId: { in: personIds } };
    const attempts = await tx.assignmentAttempt.findMany({
      where: own,
      select: {
        id: true,
        positionId: true,
        state: true,
        supersededAt: true,
      },
    });
    await eraseSwaps(
      tx,
      personIds,
      attempts.map(({ id }) => id),
    );
    const active: ReadonlySet<string> = new Set(activeAssignmentStates);
    const freed = attempts.filter(
      ({ state, supersededAt }) => active.has(state) && !supersededAt,
    );
    await tx.position.updateMany({
      where: { id: { in: freed.map(({ positionId }) => positionId) } },
      data: { state: "OPEN" },
    });
    await tx.assignmentAttempt.deleteMany({ where: own });
    await tx.absence.deleteMany({ where: own });
    await tx.servicePreference.deleteMany({ where: own });
  });
