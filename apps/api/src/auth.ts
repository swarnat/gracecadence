import type {
  AccountIdentityChange,
  IssueInvitationCommand,
} from "@gemeinde/contracts/accounts";
import type { AccountUseCases } from "@gemeinde/backend/accounts";

export const Auth = Symbol("account use cases");

export type Auth = Omit<AccountUseCases, "issueInvitation"> & {
  issueInvitationInTransaction: (
    command: IssueInvitationCommand,
    canManageAccess: boolean,
  ) => Promise<void>;
  changeIdentityInTransaction: (
    command: AccountIdentityChange,
  ) => Promise<void>;
  requiresAccessVerification: (personId: string) => Promise<boolean>;
  /** Counts attempts per key and window; raises `rate_limited` above the limit. */
  rateLimit: (
    key: string,
    limit: number,
    windowMs: number,
    count?: number,
  ) => Promise<void>;
};
