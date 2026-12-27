import type { PlacedOffer } from "@gemeinde/backend/registrations";
import type { AppConfig } from "../../config";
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

/** Queues the mail that tells somebody that a waiting registration got a place. */
export function promotionMail(mail: Mail, config: AppConfig) {
  return async ({ registrationId, offer, recipient, people }: Promotion) => {
    const { name } = offer.group;
    await mail.enqueue(
      registrationPromotedMail.key({ registrationId, personId: recipient.id }),
      {
        to: recipient.email,
        recipientId: recipient.id,
        subject: "Anmeldung bestätigt: " + name,
        text: [
          `Deine Anmeldung für „${name}“ ist bestätigt. Einen Platz bekommt: ${names.format(people)}.`,
          `Zeitraum: ${day(offer.startsOn)} bis ${day(offer.endsOn)}`,
          `Die Anmeldung ist damit verbindlich. Bis zum ${day(offer.deadline)} kannst du sie unter „Anmeldungen“ zurückziehen. Danach wende dich an die Leitung.`,
          new URL("/anmeldungen", config.env.APP_URL).href,
        ].join("\n\n"),
      },
    );
  };
}

type Rejection = Omit<Promotion, "people"> & { person: string };
export type QueueRejectionMail = (rejection: Rejection) => Promise<void>;

/** Queues the mail that tells somebody that the staff declined. */
export function rejectionMail(mail: Mail): QueueRejectionMail {
  return async ({ registrationId, offer, recipient, person }) => {
    const { name } = offer.group;
    await mail.enqueue("registration-rejected:" + registrationId, {
      to: recipient.email,
      recipientId: recipient.id,
      subject: "Anmeldung nicht möglich: " + name,
      text: `Die Anmeldung von ${person} für „${name}“ konnte leider nicht angenommen werden.\n\nBei Fragen wende dich an die Leitung.`,
    });
  };
}
