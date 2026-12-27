import { transferRegistrations } from "@gemeinde/backend/registrations";
import type { Database } from "../../database";
import type {
  PlaceAssignment,
  RegistrationTransfers,
} from "../../registrations-use-cases";
import { saveState } from "./placement";

export function createRegistrationTransfers(
  db: Database,
  assignPlaces: PlaceAssignment,
): RegistrationTransfers {
  return (command) =>
    db.joinOwnedWrite("registrations", async (tx) => {
      await transferRegistrations(command, {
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
      });
      // Two people who both took a place are one now.
      await assignPlaces({ personId: command.toPersonId });
    });
}
