import type {
  AccountIdentityChange,
  IssueInvitationCommand,
} from "@gemeinde/contracts/accounts";
import type { AccountUseCases } from "@gemeinde/backend/accounts";

export const Auth = Symbol("account use cases");

/** Shared limit for previewing and answering service and swap links per address. */
export const linkAttempts = { limit: 90, windowMs: 15 * 60_000 } as const;
export type Auth = Omit<AccountUseCases, "issueInvitation"> & {
  issueInvitationInTransaction(
    command: IssueInvitationCommand,
    canManageAccess: boolean,
  ): Promise<void>;
  changeIdentityInTransaction(command: AccountIdentityChange): Promise<void>;
  requiresAccessVerification(personId: string): Promise<boolean>;
  rateLimit(
    key: string,
    limit: number,
    windowMs: number,
    count?: number,
  ): Promise<void>;
};
