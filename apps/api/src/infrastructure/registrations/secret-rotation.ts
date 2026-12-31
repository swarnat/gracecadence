import type { Database } from "../../database";
import { guestRegistrationToken } from "../../primitives";
import {
  batches,
  outdatedLinks,
  type RenewedTokens,
  type SecretChange,
} from "../stored-secrets";

export async function renewGuestLinks(
  db: Database,
  change: SecretChange,
  tokens: RenewedTokens,
) {
  const requests = await db
    .readClient("registrations")
    .guestRegistration.findMany({ select: { id: true, digest: true } });
  const outdated = outdatedLinks(
    requests,
    guestRegistrationToken,
    change,
    tokens,
  );
  for (const batch of batches(outdated))
    await db.writeOwned("registrations", null, async (tx) => {
      for (const update of batch) await tx.guestRegistration.update(update);
    });
}
