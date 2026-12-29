import type { RegistrationState } from "@gemeinde/contracts/registrations";
import type { Prisma } from "@prisma/client";
import type { Database } from "../../database";

type Tx = Prisma.TransactionClient;

/** Deletes registrations and the submissions that are empty afterwards. */
export async function removeRegistrations(
  tx: Tx,
  where: Prisma.RegistrationWhereInput,
) {
  const found = await tx.registration.findMany({
    where,
    select: { id: true, bundleId: true },
  });
  const ids = found.map(({ id }) => id);
  await tx.registrationOutbox.deleteMany({
    where: { registrationId: { in: ids } },
  });
  await tx.registration.deleteMany({ where: { id: { in: ids } } });
  const empty: Prisma.RegistrationBundleWhereInput = {
    id: { in: found.map(({ bundleId }) => bundleId) },
    registrations: { none: {} },
  };
  await tx.guestRegistration.deleteMany({ where: { submission: empty } });
  await tx.registrationBundle.deleteMany({ where: empty });
}

type Remaining = {
  personId: string;
  state: RegistrationState;
  person: { archivedAt: Date | null };
};
const takesPart = ({ state, person }: Remaining) =>
  !person.archivedAt && state !== "CANCELLED" && state !== "REJECTED";

/**
 * Submissions for others stay. Somebody who still takes part, if there is
 * one, replaces whoever submitted it. A link that was mailed to a guest ends.
 */
async function passOnSubmissions(tx: Tx, personIds: string[]) {
  const submitted = await tx.registrationBundle.findMany({
    where: { submittedById: { in: personIds } },
    select: {
      id: true,
      registrations: {
        select: {
          personId: true,
          state: true,
          person: { select: { archivedAt: true } },
        },
        orderBy: { id: "asc" },
      },
    },
  });
  for (const { id, registrations } of submitted) {
    await tx.guestRegistration.deleteMany({ where: { submissionId: id } });
    const next = registrations.find(takesPart) ?? registrations[0];
    if (next)
      await tx.registrationBundle.update({
        where: { id },
        data: { submittedById: next.personId },
      });
    else await tx.registrationBundle.delete({ where: { id } });
  }
}

export const createRegistrationErasure =
  (db: Database) => (personIds: string[]) =>
    db.joinOwnedWrite("registrations", async (tx) => {
      await removeRegistrations(tx, { personId: { in: personIds } });
      await passOnSubmissions(tx, personIds);
    });
