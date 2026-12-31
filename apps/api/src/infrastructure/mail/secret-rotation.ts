import type { Database } from "../../database";
import { seal } from "../../primitives";
import {
  batches,
  openStored,
  renewLinks,
  type RenewedTokens,
  type Secrets,
} from "../stored-secrets";

/** Reads all waiting mails; the result seals the outdated ones anew. */
export async function prepareWaitingMails(db: Database, secrets: Secrets) {
  const mails = await db.readClient("mail").outboundMail.findMany({
    where: {
      sentAt: null,
      canceledAt: null,
      failedAt: null,
      encrypted: { not: "" },
    },
    select: { id: true, encrypted: true },
  });
  const stale = mails
    .map(({ id, encrypted }) => ({ id, ...openStored(secrets, encrypted) }))
    .filter((mail) => mail.stale);
  return async (tokens: RenewedTokens) => {
    for (const batch of batches(stale))
      await db.writeOwned("mail", null, async (tx) => {
        for (const { id, text } of batch)
          await tx.outboundMail.update({
            where: { id },
            data: {
              encrypted: seal(secrets.APP_SECRET, renewLinks(text, tokens)),
            },
          });
      });
  };
}
