import type { Database } from "../../database";
import { seal } from "../../primitives";
import { batches, openStored, type Secrets } from "../stored-secrets";

/** Reads all second factors; the result seals the outdated ones anew. */
export async function prepareSecondFactors(db: Database, secrets: Secrets) {
  const accounts = await db.readClient("accounts").userAccount.findMany({
    where: { totpSecret: { not: null } },
    select: { id: true, totpSecret: true },
  });
  const stale = accounts
    .map(({ id, totpSecret }) => ({
      id,
      ...openStored(secrets, totpSecret ?? ""),
    }))
    .filter((account) => account.stale);
  return async () => {
    for (const batch of batches(stale))
      await db.writeOwned("accounts", null, async (tx) => {
        for (const { id, text } of batch)
          await tx.userAccount.update({
            where: { id },
            data: { totpSecret: seal(secrets.APP_SECRET, text) },
          });
      });
  };
}
