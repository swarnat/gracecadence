import type { PlacedOffer } from "@gemeinde/backend/registrations";
import type { AppConfig } from "../../config";
import type { Database } from "../../database";
import type { Mail } from "../../mail";
import { registrationPromotedMail } from "../../mail-kinds";
import { dateObject } from "../../primitives";

const dayFormat = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "long",
  timeZone: "UTC",
});
const names = new Intl.ListFormat("de-DE");
const day = (label: string) => dayFormat.format(dateObject(label));

type Promotion = {
  registrationId: string;
  offer: PlacedOffer;
  recipient: { id: string; email: string };
  /** First names of the people who got a place. */
  people: string[];
};
export type QueuePromotionMail = (promotion: Promotion) => Promise<void>;

/** Queues the mail that tells somebody that a waiting registration moved up. */
export function promotionMail(mail: Mail, config: AppConfig) {
  return async ({ registrationId, offer, recipient, people }: Promotion) => {
    const { name } = offer.group;
    await mail.enqueue(
      registrationPromotedMail.key({ registrationId, personId: recipient.id }),
      {
        to: recipient.email,
        recipientId: recipient.id,
        subject: "Platz frei: " + name,
        text: [
          `Bei „${name}“ ist ein Platz frei geworden. Bestätigt für: ${names.format(people)}.`,
          `Zeitraum: ${day(offer.startsOn)} bis ${day(offer.endsOn)}`,
          `Die Anmeldung ist damit verbindlich. Bis zum ${day(offer.deadline)} kannst du sie unter „Anmeldungen“ zurückziehen. Danach wende dich an die Leitung.`,
          new URL("/anmeldungen", config.env.APP_URL).href,
        ].join("\n\n"),
      },
    );
  };
}

/** The mail is current while somebody of the submission still has the place. */
export function registerPromotionMailCheck(db: Database, mail: Mail) {
  mail.registerDeliveryCheck(
    registrationPromotedMail,
    async ({ registrationId, personId }, { to }) => {
      const client = db.readClient("registrations");
      const [bundle, person] = await Promise.all([
        client.registrationBundle.findFirst({
          where: {
            AND: [
              { registrations: { some: { id: registrationId } } },
              { registrations: { some: { state: "CONFIRMED" } } },
            ],
          },
          select: { id: true },
        }),
        client.person.findFirst({
          where: { id: personId, archivedAt: null, email: to },
          select: { id: true },
        }),
      ]);
      return !!bundle && !!person;
    },
  );
}
