import type {
  AccountReader,
  AccountTransaction,
  IdentityChangeTransaction,
} from "@gemeinde/backend/accounts";
import type { Prisma } from "@prisma/client";
import { hasUserMembership } from "../../access";
import type { Database } from "../../database";
import type { Mail } from "../../mail";
import { accountLinkMail } from "../../mail-kinds";

export function accountReader(
  read: <T>(query: (tx: Prisma.TransactionClient) => Promise<T>) => Promise<T>,
): AccountReader {
  return {
    accountByEmail: (email) =>
      read(({ userAccount }) =>
        userAccount.findUnique({ where: { email }, include: { person: true } }),
      ),
    sessionByDigest: (digest) =>
      read(({ session }) =>
        session.findUnique({
          where: { digest },
          include: { account: { include: { person: true } } },
        }),
      ),
    currentAccount: (actor, now) =>
      read(async ({ session }) => {
        const match = await session.findFirst({
          where: {
            id: actor.sessionId,
            accountId: actor.accountId,
            revokedAt: null,
            expiresAt: { gt: now },
            account: {
              archivedAt: null,
              personId: actor.personId,
              person: { archivedAt: null },
            },
          },
          include: { account: true },
        });
        return match?.account ?? null;
      }),
    person: (id) =>
      read(({ person }) =>
        person.findFirst({
          where: { id, archivedAt: null },
          include: { account: true },
        }),
      ),
    latestInvitation: (personId) =>
      read(({ accountToken }) =>
        accountToken.findFirst({
          where: { personId, kind: "INVITATION" },
          orderBy: { createdAt: "desc" },
        }),
      ),
    hasAccessIdentity: (personId) =>
      read(async (tx) => !!(await hasUserMembership(tx, personId))),
    hasRedeemableLink: (digest, kind, now) =>
      read(
        async ({ accountToken }) =>
          !!(await accountToken.findFirst({
            where: {
              digest,
              kind,
              usedAt: null,
              revokedAt: null,
              expiresAt: { gt: now },
              person: { archivedAt: null },
            },
            select: { id: true },
          })),
      ),
  };
}

async function revokeAccountSessions(
  tx: Prisma.TransactionClient,
  accountId: string,
  revokedAt: Date,
  except?: string,
) {
  await tx.session.updateMany({
    where: {
      accountId,
      revokedAt: null,
      ...(except ? { id: { not: except } } : {}),
    },
    data: { revokedAt },
  });
  // A full revocation (password reset, identity change) also ends calendar
  // subscriptions that a former session may have created.
  if (!except)
    await tx.calendarFeedToken.updateMany({
      where: { accountId, revokedAt: null },
      data: { revokedAt },
    });
}

type Tx = Prisma.TransactionClient;
type Link = Parameters<AccountTransaction["issueLink"]>[0];

function sessionStore(tx: Tx) {
  return {
    async createSession(accountId: string, digest: string, expiresAt: Date) {
      await tx.session.create({ data: { accountId, digest, expiresAt } });
    },
    async revokeSession(id: string, revokedAt: Date) {
      await tx.session.updateMany({
        where: { id, revokedAt: null },
        data: { revokedAt },
      });
    },
    revokeSessions: (accountId: string, revokedAt: Date, except?: string) =>
      revokeAccountSessions(tx, accountId, revokedAt, except),
  } satisfies Partial<AccountTransaction>;
}

function credentialStore(tx: Tx) {
  return {
    accountById: (id: string) =>
      tx.userAccount.findUnique({ where: { id }, include: { person: true } }),
    async changeCredentials(
      id: string,
      data: Parameters<AccountTransaction["changeCredentials"]>[1],
    ) {
      await tx.userAccount.update({ where: { id }, data });
    },
    async createAccount(
      personId: string,
      email: string,
      passwordHash: string,
      verifiedForAccess: boolean,
    ) {
      await tx.userAccount.create({
        data: { personId, email, passwordHash, verifiedForAccess },
      });
    },
    async verifyExistingAccount(
      id: string,
      email: string,
      passwordHash: string,
    ) {
      await tx.userAccount.update({
        where: { id },
        data: {
          email,
          passwordHash,
          verifiedForAccess: true,
          totpSecret: null,
          totpPending: null,
          totpStep: null,
        },
      });
    },
  } satisfies Partial<AccountTransaction>;
}

/** Stores an invitation or reset link and queues its mail in the same transaction. */
async function issueLink(
  tx: Tx,
  mail: Mail,
  { link, digest, raw }: { link: Link; digest: string; raw: string },
) {
  const token = await tx.accountToken.create({ data: { ...link, digest } });
  const invite = link.kind === "INVITATION";
  const subject = invite
    ? "Einladung zur Gemeindeplanung"
    : "Passwort zurücksetzen";
  const url = mail.link(invite ? "/einladung" : "/passwort", raw);
  await mail.enqueue(accountLinkMail.key({ tokenId: token.id }), {
    to: link.email,
    subject,
    text: subject + "\n\n" + url,
  });
}

function linkStore(
  tx: Tx,
  mail: Mail,
): Pick<
  AccountTransaction,
  "linkByDigest" | "issueLink" | "revokeLinks" | "consumeLink"
> {
  return {
    linkByDigest: (digest) =>
      tx.accountToken.findUnique({
        where: { digest },
        include: { person: { include: { account: true } } },
      }),
    issueLink: (link, digest, raw) =>
      issueLink(tx, mail, { link, digest, raw }),
    async revokeLinks(personId, kind, revokedAt, except) {
      await tx.accountToken.updateMany({
        where: {
          personId,
          kind,
          usedAt: null,
          revokedAt: null,
          ...(except ? { id: { not: except } } : {}),
        },
        data: { revokedAt },
      });
    },
    async consumeLink(id, usedAt) {
      await tx.accountToken.update({ where: { id }, data: { usedAt } });
    },
  };
}

function recoveryCodeStore(
  tx: Tx,
): Pick<
  AccountTransaction,
  "createRecoveryCodes" | "consumeRecoveryCode" | "revokeRecoveryCodes"
> {
  return {
    async createRecoveryCodes(personId, digests) {
      for (const digest of digests)
        await tx.recoveryCode.create({ data: { personId, digest } });
    },
    async consumeRecoveryCode(personId, digest, usedAt) {
      const used = await tx.recoveryCode.updateMany({
        where: { personId, digest, usedAt: null },
        data: { usedAt },
      });
      return used.count === 1;
    },
    async revokeRecoveryCodes(personId, usedAt) {
      await tx.recoveryCode.updateMany({
        where: { personId, usedAt: null },
        data: { usedAt },
      });
    },
  };
}

export function accountTransaction(
  db: Database,
  tx: Prisma.TransactionClient,
  mail: Mail,
): AccountTransaction {
  return {
    ...accountReader((query) => query(tx)),
    ...sessionStore(tx),
    ...credentialStore(tx),
    ...linkStore(tx, mail),
    attribute: (personId) => db.attribute(personId),
    ...recoveryCodeStore(tx),
  };
}

export function identityChangeTransaction(
  tx: Prisma.TransactionClient,
): IdentityChangeTransaction {
  return {
    async revokeInvitations(personId, revokedAt, delegatedOnly) {
      await tx.accountToken.updateMany({
        where: {
          personId,
          kind: "INVITATION",
          usedAt: null,
          revokedAt: null,
          ...(delegatedOnly ? { issuedByAccessManager: false } : {}),
        },
        data: { revokedAt },
      });
    },
    async revokePersonSessions(personId, revokedAt) {
      await tx.session.updateMany({
        where: { account: { personId }, revokedAt: null },
        data: { revokedAt },
      });
      await tx.calendarFeedToken.updateMany({
        where: { account: { personId }, revokedAt: null },
        data: { revokedAt },
      });
    },
    async revokeAccountLinks(personId, revokedAt) {
      await tx.accountToken.updateMany({
        where: { personId, usedAt: null, revokedAt: null },
        data: { revokedAt },
      });
    },
    async moveAccount(id, personId, requiresVerification) {
      await tx.userAccount.update({
        where: { id },
        data: {
          personId,
          verifiedForAccess: requiresVerification ? false : undefined,
        },
      });
    },
    revokeSessions: (accountId, revokedAt) =>
      revokeAccountSessions(tx, accountId, revokedAt),
    async moveRecoveryCodes(fromPersonId, toPersonId) {
      await tx.recoveryCode.updateMany({
        where: { personId: fromPersonId, usedAt: null },
        data: { personId: toPersonId },
      });
    },
  };
}
