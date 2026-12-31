import type { Database } from "../../database";
import { seal } from "../../primitives";
import { batches, openStored, type Secrets } from "../stored-secrets";

/** The value under the current secret; undefined leaves the column alone. */
function resealed(secrets: Secrets, value: string | null) {
  if (value === null) return undefined;
  const { text, stale } = openStored(secrets, value);
  return stale ? seal(secrets.APP_SECRET, text) : undefined;
}

/** An unfinished setup expires within minutes, so it never blocks the start. */
function resealedSetup(secrets: Secrets, value: string | null) {
  try {
    return resealed(secrets, value);
  } catch {
    return undefined;
  }
}

/** Reads all second factors; the result seals the outdated ones anew. */
export async function prepareSecondFactors(db: Database, secrets: Secrets) {
  const accounts = await db.readClient("accounts").userAccount.findMany({
    where: {
      OR: [{ totpSecret: { not: null } }, { totpPending: { not: null } }],
    },
    select: { id: true, totpSecret: true, totpPending: true },
  });
  const updates = accounts
    .map(({ id, totpSecret, totpPending }) => ({
      where: { id },
      data: {
        totpSecret: resealed(secrets, totpSecret),
        totpPending: resealedSetup(secrets, totpPending),
      },
    }))
    .filter(({ data }) => data.totpSecret ?? data.totpPending);
  return async () => {
    for (const batch of batches(updates))
      await db.writeOwned("accounts", null, async (tx) => {
        for (const update of batch) await tx.userAccount.update(update);
      });
  };
}
