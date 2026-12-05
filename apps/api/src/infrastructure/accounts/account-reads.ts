import { hasUserMembership } from "../../access";
import type { AccountReads } from "../../account-reads";
import type { Database } from "../../database";

export function createAccountReads(db: Database): AccountReads {
  return {
    hasActiveAccount: (personId) =>
      db.readOwned(
        "accounts",
        async ({ userAccount }) =>
          !!(await userAccount.findFirst({
            where: { personId, archivedAt: null },
            select: { id: true },
          })),
      ),
    accountReference: (personId) =>
      db.readOwned("accounts", ({ userAccount }) =>
        userAccount.findUnique({ where: { personId }, select: { id: true } }),
      ),
    mayDeliverLink: (id, email, now) =>
      db.readOwned("accounts", async (tx) => {
        const token = await tx.accountToken.findFirst({
          where: {
            id,
            email,
            usedAt: null,
            revokedAt: null,
            expiresAt: { gt: now },
            person: { archivedAt: null },
          },
          select: {
            kind: true,
            issuedByAccessManager: true,
            person: {
              select: {
                id: true,
                email: true,
                account: {
                  select: {
                    email: true,
                    archivedAt: true,
                    verifiedForAccess: true,
                  },
                },
              },
            },
          },
        });
        if (!token) return false;
        const { person } = token;
        if (token.kind === "RESET")
          return person.account?.email === email && !person.account.archivedAt;
        return (
          (!person.account ||
            (token.issuedByAccessManager &&
              !person.account.archivedAt &&
              !person.account.verifiedForAccess)) &&
          person.email === email &&
          (token.issuedByAccessManager ||
            !(await hasUserMembership(tx, person.id)))
        );
      }),
  };
}
