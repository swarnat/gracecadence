import type { Prisma } from "@prisma/client";
import type { Database } from "../../database";
import { serviceResponseToken, swapOfferToken } from "../../primitives";
import {
  batches,
  outdatedLinks,
  type RenewedTokens,
  type SecretChange,
} from "../stored-secrets";

type Transaction = Prisma.TransactionClient;

const select = { id: true, digest: true } as const;

/** The links of replaced requests and ended swaps are void and stay so. */
export async function renewServiceLinks(
  db: Database,
  change: SecretChange,
  tokens: RenewedTokens,
) {
  const reads = db.readClient("service-planning");
  const attempts = await reads.assignmentAttempt.findMany({
    where: { supersededAt: null },
    select,
  });
  const offers = await reads.swapOffer.findMany({
    where: { swap: { status: { in: ["OFFERED", "AWAITING_APPROVAL"] } } },
    select,
  });
  const requestLinks = outdatedLinks(
    attempts,
    serviceResponseToken,
    change,
    tokens,
  );
  const offerLinks = outdatedLinks(offers, swapOfferToken, change, tokens);
  const updates = [
    ...requestLinks.map(
      (update) => (tx: Transaction) => tx.assignmentAttempt.update(update),
    ),
    ...offerLinks.map(
      (update) => (tx: Transaction) => tx.swapOffer.update(update),
    ),
  ];
  for (const batch of batches(updates))
    await db.writeOwned("service-planning", null, async (tx) => {
      for (const update of batch) await update(tx);
    });
}
