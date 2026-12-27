import { transferRegistrations } from "@gemeinde/backend/registrations";
import type { Database } from "../../database";
import type { RegistrationTransfers } from "../../registrations-use-cases";
import { saveState } from "./registrations";

export function createRegistrationTransfers(
  db: Database,
): RegistrationTransfers {
  return (command) =>
    db.joinOwnedWrite("registrations", (tx) =>
      transferRegistrations(command, {
        async loadRegistrations(personIds) {
          const registrations = await tx.registration.findMany({
            where: { personId: { in: personIds } },
            select: {
              id: true,
              personId: true,
              state: true,
              bundleId: true,
              bundle: { select: { offerId: true } },
            },
          });
          return registrations.map(({ bundle, ...registration }) => ({
            ...registration,
            ...bundle,
          }));
        },
        async moveRegistration(id, personId) {
          await tx.registration.update({ where: { id }, data: { personId } });
        },
        saveState: (id, state) => saveState(tx, id, state),
        async moveSubmissions(submittedById, toPersonId) {
          await tx.registrationBundle.updateMany({
            where: { submittedById },
            data: { submittedById: toPersonId },
          });
        },
      }),
    );
}
