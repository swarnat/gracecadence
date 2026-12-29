import { deleteExpiredAnswers } from "@gemeinde/backend/registrations";
import { defaultSettings } from "@gemeinde/contracts/administration";
import type { Prisma } from "@prisma/client";
import type { Database } from "../../database";
import { dateObject, dayOf } from "../../primitives";
import { inOfferTurn } from "./turns";

const answered = {
  values: { not: {} },
} satisfies Prisma.RegistrationWhereInput;

/** Clears the answers whose period has ended, one offer per transaction. */
export function clearExpiredAnswers(db: Database) {
  const client = db.readClient("registrations");
  return deleteExpiredAnswers({
    today: () => dayOf(),
    async retentionDays() {
      const settings = await client.settings.findFirst({
        select: { answerRetentionDays: true },
      });
      return (settings ?? defaultSettings).answerRetentionDays;
    },
    async findEndedBefore(day) {
      const offers = await client.offer.findMany({
        where: {
          endsOn: { lt: dateObject(day) },
          bundles: { some: { registrations: { some: answered } } },
        },
        select: { id: true },
      });
      return offers.map(({ id }) => id);
    },
    async deleteAnswers(offerId, endedBefore) {
      await inOfferTurn(offerId, () =>
        db.writeOwned("registrations", null, ({ registration }) =>
          registration.updateMany({
            where: {
              ...answered,
              bundle: {
                is: {
                  offerId,
                  offer: { is: { endsOn: { lt: dateObject(endedBefore) } } },
                },
              },
            },
            data: { values: {} },
          }),
        ),
      );
    },
  });
}
