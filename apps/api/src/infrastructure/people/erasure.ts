import type { PersonDeletionTransaction } from "@gemeinde/backend/people";
import type { Prisma } from "@prisma/client";
import type { AccountReads } from "../../account-reads";
import { identity } from "./transactions";

/**
 * What removes everything the other modules store about the people, in the
 * caller's transaction. Every module that refers to `Person` provides one;
 * person-deletion.test.ts searches the whole database for leftovers.
 */
export type PersonErasures = Readonly<
  Record<string, (personIds: string[]) => Promise<void>>
>;

export interface ErasureDeps {
  readonly erasures: PersonErasures;
  readonly accountReference: AccountReads["accountReference"];
}

export function deletionTransaction(
  tx: Prisma.TransactionClient,
  { erasures, accountReference }: ErasureDeps,
): PersonDeletionTransaction {
  return {
    ...identity(tx),
    async mergedInto(personIds) {
      const merged = await tx.person.findMany({
        where: { mergedIntoId: { in: personIds } },
        select: { id: true },
      });
      return merged.map(({ id }) => id);
    },
    async erase(personIds) {
      for (const personId of personIds) {
        const account = await accountReference(personId);
        if (account)
          await tx.savedView.deleteMany({ where: { accountId: account.id } });
      }
      for (const erase of Object.values(erasures)) await erase(personIds);
      const theirs = { in: personIds };
      await tx.relationship.deleteMany({
        where: { OR: [{ sourceId: theirs }, { targetId: theirs }] },
      });
      // One by one: duplicates refer to the person they were merged into.
      for (const id of personIds) await tx.person.delete({ where: { id } });
    },
  };
}
