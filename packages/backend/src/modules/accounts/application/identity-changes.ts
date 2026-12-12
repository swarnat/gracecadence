import { parseInput } from "@gemeinde/foundation";
import {
  accountIdentityChange,
  type AccountIdentityChange,
} from "@gemeinde/contracts/accounts";

export interface IdentityChangeTransaction {
  revokeInvitations(
    personId: string,
    now: Date,
    delegatedOnly: boolean,
  ): Promise<void>;
  revokePersonSessions(personId: string, now: Date): Promise<void>;
  revokeAccountLinks(personId: string, now: Date): Promise<void>;
  moveAccount(
    accountId: string,
    toPersonId: string,
    requiresVerification: boolean,
  ): Promise<void>;
  revokeSessions(accountId: string, now: Date): Promise<void>;
  moveRecoveryCodes(fromPersonId: string, toPersonId: string): Promise<void>;
}

export async function applyAccountIdentityChange(
  command: AccountIdentityChange,
  tx: IdentityChangeTransaction,
  now: () => Date,
) {
  const change = parseInput(accountIdentityChange, command);
  switch (change.name) {
    case "accounts.revoke-invitations.v1":
      await tx.revokeInvitations(
        change.personId,
        now(),
        change.delegatedOnly ?? false,
      );
      break;
    case "accounts.revoke-person-access.v1":
      await tx.revokePersonSessions(change.personId, change.revokedAt);
      await tx.revokeAccountLinks(change.personId, change.revokedAt);
      break;
    case "accounts.revoke-account-links.v1":
      await tx.revokeAccountLinks(change.personId, change.revokedAt);
      break;
    case "accounts.transfer-person-account.v1":
      await tx.moveAccount(
        change.accountId,
        change.toPersonId,
        change.requiresVerification,
      );
      await tx.revokeSessions(change.accountId, change.revokedAt);
      await tx.moveRecoveryCodes(change.fromPersonId, change.toPersonId);
      break;
  }
}
