import { Logger } from "@nestjs/common";
import type { Database } from "../database";
import { prepareSecondFactors } from "../infrastructure/accounts/secret-rotation";
import { prepareWaitingMails } from "../infrastructure/mail/secret-rotation";
import { renewGuestLinks } from "../infrastructure/registrations/secret-rotation";
import { renewServiceLinks } from "../infrastructure/service-planning/secret-rotation";
import type { RenewedTokens, Secrets } from "../infrastructure/stored-secrets";

/**
 * Moves stored data to APP_SECRET before the application answers requests or
 * sends mail. It fails before the first change if a value cannot be read.
 * Running it again changes nothing, so an interrupted run continues with the
 * next start.
 *
 * Links of the replaced secret stop working, because whoever knows it could
 * forge them.
 */
export async function applySecret(db: Database, secrets: Secrets) {
  const { APP_SECRET: secret, APP_SECRET_PREVIOUS: previous } = secrets;
  const sealSecondFactors = await prepareSecondFactors(db, secrets);
  const sealWaitingMails = await prepareWaitingMails(db, secrets);
  const tokens: RenewedTokens = new Map();
  if (previous && previous !== secret) {
    const change = { secret, previous };
    await renewServiceLinks(db, change, tokens);
    await renewGuestLinks(db, change, tokens);
  }
  await sealSecondFactors();
  // Last, because the waiting mails take over the renewed links.
  await sealWaitingMails(tokens);
  if (previous)
    new Logger("Bootstrap").warn(
      "Alle gespeicherten Daten verwenden jetzt APP_SECRET. Entferne APP_SECRET_PREVIOUS aus der Konfiguration.",
    );
}
