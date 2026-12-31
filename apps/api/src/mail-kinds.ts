/**
 * Kinds of mail whose delivery depends on module state. The key of a queued
 * mail is built and parsed by the same kind, so a renamed format cannot
 * silently bypass its delivery check.
 */
export type MailKind<Field extends string> = {
  prefix: string;
  key(parts: Record<Field, string | number>): string;
  parse(key: string): Record<Field, string> | null;
};

function mailKind<const Field extends string>(
  prefix: string,
  fields: readonly Field[],
): MailKind<Field> {
  return {
    prefix,
    key: (parts) => [prefix, ...fields.map((field) => parts[field])].join(":"),
    parse(key) {
      if (!key.startsWith(prefix + ":")) return null;
      const values = key.slice(prefix.length + 1).split(":");
      if (values.length !== fields.length || values.some((value) => !value))
        return null;
      return Object.fromEntries(
        fields.map((field, index) => [field, values[index]]),
      ) as Record<Field, string>;
    },
  };
}

/** A message that somebody wrote to a person. */
export const messageMail = mailKind("message", ["messageId", "personId"]);
export const accountLinkMail = mailKind("account", ["tokenId"]);
export const scheduleMail = mailKind("schedule", [
  "eventId",
  "version",
  "personId",
]);
export const scheduleCanceledMail = mailKind("schedule-canceled", [
  "eventId",
  "version",
  "personId",
]);
/** Names what is new for a person; `mailId` only keeps the keys apart. */
export const notificationMail = mailKind("notification", [
  "personId",
  "mailId",
]);
/** One mail of an issue for each address; `address` is its digest. */
export const newsletterMail = mailKind("newsletter", ["issueId", "address"]);
export const newsletterTestMail = mailKind("newsletter-test", [
  "issueId",
  "mailId",
]);
/** Asks somebody without an account to confirm a subscription. */
export const newsletterConfirmMail = mailKind("newsletter-confirm", [
  "subscriptionId",
  "mailId",
]);
/** `registrationId` is one of the promoted submission. */
export const registrationPromotedMail = mailKind("registration-promoted", [
  "registrationId",
  "personId",
]);
/** Asks a guest to confirm the mail address of a registration. */
export const guestRegistrationMail = mailKind("guest-registration", [
  "requestId",
]);
export const swapOfferMail = mailKind("swap:offer", ["offerId"]);
