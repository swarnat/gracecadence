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

/**
 * Submissions for others stay, because those people still take part. The
 * first of them takes the place of whoever submitted it. A link that was
 * mailed to a guest ends.
 */
async function passOnSubmissions(tx: Tx, personIds: string[]) {
  const submitted = await tx.registrationBundle.findMany({
    where: { submittedById: { in: personIds } },
    select: {
      id: true,
      registrations: {
        select: { personId: true },
        orderBy: { id: "asc" },
        take: 1,
      },
    },
  });
  for (const { id, registrations } of submitted) {
    await tx.guestRegistration.deleteMany({ where: { submissionId: id } });
    const [first] = registrations;
    if (first)
      await tx.registrationBundle.update({
        where: { id },
        data: { submittedById: first.personId },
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
