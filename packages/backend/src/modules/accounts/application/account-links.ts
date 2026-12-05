import {
  acceptInvitationCommand,
  getPasswordPolicyQuery,
  issueInvitationCommand,
  requestPasswordResetCommand,
  resetPasswordCommand,
  type AcceptInvitationCommand,
  type GetInvitationStatusQuery,
  type GetPasswordPolicyQuery,
  type IssueInvitationCommand,
  type RequestPasswordResetCommand,
  type ResetPasswordCommand,
} from "@gemeinde/contracts/accounts";
import { UseCaseError } from "@gemeinde/foundation";
import {
  activeLink,
  assertPasswordLength,
  attemptWindow,
  invalidLink,
  invitationAge,
  resetLinkAge,
  usableAccount,
  type LinkKind,
} from "../domain/account.js";
import { input } from "./input.js";
import type { AccountPorts, AccountTransaction } from "./ports.js";

export type InvitationStatus = {
  email: string;
  createdAt: Date | null;
  expiresAt: Date | null;
  state: "ACCEPTED" | "EXPIRED" | "OPEN" | "FAILED" | "VERIFICATION_REQUIRED";
  requiresVerification?: boolean;
};

export function accountLinks(port: AccountPorts) {
  async function issue(
    tx: AccountTransaction,
    kind: LinkKind,
    personId: string,
    email: string,
    issuedByAccessManager = false,
  ) {
    const raw = port.token();
    const now = port.now();
    if (kind === "INVITATION") await tx.revokeLinks(personId, kind, now);
    const expiresAt = new Date(
      +now + (kind === "INVITATION" ? invitationAge : resetLinkAge),
    );
    await tx.issueLink(
      { kind, personId, email, issuedByAccessManager, expiresAt },
      port.digest(raw),
      raw,
    );
  }

  async function redeem(
    kind: LinkKind,
    data: ResetPasswordCommand["input"],
    ip: string,
  ) {
    await port.rateLimit("redeem:" + ip, 35, attemptWindow);
    const tokenDigest = port.digest(data.token);
    if (!(await port.read.hasRedeemableLink(tokenDigest, kind, port.now())))
      invalidLink();
    assertPasswordLength(data.password, port.passwordMinimum());
    const passwordHash = await port.hashPassword(data.password);

    await port.write(null, async (tx) => {
      const record = await tx.linkByDigest(tokenDigest);
      const now = port.now();
      if (
        !record ||
        record.kind !== kind ||
        !activeLink(record, now) ||
        record.person.archivedAt
      )
        invalidLink();
      tx.attribute(record.personId);
      if (kind === "INVITATION") {
        if (
          !record.issuedByAccessManager &&
          (await tx.hasAccessIdentity(record.personId))
        )
          throw new UseCaseError(
            "invalid",
            "Für diese Identität ist eine Einladung der Rechteverwaltung erforderlich.",
          );
        const account = record.person.account;
        if (
          record.person.email !== record.email ||
          (account &&
            (!record.issuedByAccessManager ||
              account.verifiedForAccess ||
              account.archivedAt))
        )
          throw new UseCaseError(
            "conflict",
            "Die Einladung passt nicht mehr zur Person.",
          );
        if (account) {
          await tx.verifyExistingAccount(
            account.id,
            record.email,
            passwordHash,
          );
          await tx.revokeSessions(account.id, now);
          await tx.revokeRecoveryCodes(record.personId, now);
          await tx.revokeLinks(record.personId, "RESET", now);
        } else {
          await tx.createAccount(
            record.personId,
            record.email,
            passwordHash,
            record.issuedByAccessManager,
          );
        }
      } else {
        const account = record.person.account;
        if (!account || account.archivedAt || account.email !== record.email)
          throw new UseCaseError("invalid", "Der Link ist ungültig.");
        await tx.changeCredentials(account.id, {
          passwordHash,
          totpPending: null,
        });
        await tx.revokeSessions(account.id, now);
        await tx.revokeLinks(record.personId, kind, now, record.id);
      }
      await tx.consumeLink(record.id, now);
    });
  }

  return {
    getPasswordPolicy(query: GetPasswordPolicyQuery) {
      input(getPasswordPolicyQuery, query);
      return { minLength: port.passwordMinimum() };
    },
    async requestPasswordReset(
      command: RequestPasswordResetCommand,
      ip: string,
    ) {
      const { email } = input(requestPasswordResetCommand, command).input;
      await port.rateLimit("reset-ip:" + ip, 20, resetLinkAge);
      // Over the address limit, the request is dropped silently. Strangers
      // cannot block a reset with visible errors or flood the inbox.
      try {
        await port.rateLimit("reset-address:" + email, 5, resetLinkAge);
      } catch (error) {
        if (error instanceof UseCaseError && error.code === "rate_limited")
          return;
        throw error;
      }
      await port.write(null, async (tx) => {
        const account = await tx.accountByEmail(email);
        if (usableAccount(account))
          await issue(tx, "RESET", account.personId, account.email);
      });
    },
    issueInvitation: async (
      command: IssueInvitationCommand,
      tx: AccountTransaction,
      canManageAccess: boolean,
    ) => {
      const { personId } = input(issueInvitationCommand, command);
      const person = await tx.person(personId);
      if (!person)
        throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
      if (!canManageAccess && (await tx.hasAccessIdentity(personId)))
        throw new UseCaseError(
          "forbidden",
          "Für Änderungen an dieser Identität fehlt die Rechteverwaltung.",
        );
      if (!person.email)
        throw new UseCaseError(
          "invalid",
          "Die Person braucht eine E-Mail-Adresse.",
        );
      if (
        person.account &&
        (!canManageAccess ||
          person.account.verifiedForAccess ||
          person.account.archivedAt)
      )
        throw new UseCaseError(
          "conflict",
          "Für diese Person besteht bereits ein Konto.",
        );
      const accountAtAddress = await tx.accountByEmail(person.email);
      if (accountAtAddress && accountAtAddress.id !== person.account?.id)
        throw new UseCaseError(
          "conflict",
          "Die E-Mail-Adresse ist bereits mit einem Konto verknüpft.",
        );
      await issue(tx, "INVITATION", personId, person.email, canManageAccess);
    },
    async getInvitationStatus(
      query: GetInvitationStatusQuery,
    ): Promise<InvitationStatus | null> {
      const person = await port.read.person(query.personId);
      const requiresVerification = person?.account?.verifiedForAccess === false;
      const link = await port.read.latestInvitation(query.personId);
      if (!link)
        return requiresVerification && person.email
          ? {
              email: person.email,
              createdAt: null,
              expiresAt: null,
              state: "VERIFICATION_REQUIRED",
              requiresVerification,
            }
          : null;
      const invalidIdentity =
        !link.issuedByAccessManager &&
        (await port.read.hasAccessIdentity(query.personId));
      return {
        email: link.email,
        requiresVerification,
        createdAt: link.createdAt,
        expiresAt: link.expiresAt,
        state: link.usedAt
          ? "ACCEPTED"
          : !activeLink(link, port.now()) || invalidIdentity
            ? "EXPIRED"
            : (await port.invitationDeliveryFailed(link.id))
              ? "FAILED"
              : "OPEN",
      };
    },
    resetPassword(command: ResetPasswordCommand, ip: string) {
      return redeem("RESET", input(resetPasswordCommand, command).input, ip);
    },
    acceptInvitation(command: AcceptInvitationCommand, ip: string) {
      return redeem(
        "INVITATION",
        input(acceptInvitationCommand, command).input,
        ip,
      );
    },
  };
}
