import type { AccountActor } from "@gemeinde/contracts/accounts";
import type {
  Account,
  AccountLink,
  Enrollment,
  Identity,
  LinkedAccount,
  LinkKind,
  Session,
  SessionIdentity,
} from "../domain/account.js";

export interface AccountReader {
  accountByEmail(email: string): Promise<LinkedAccount | null>;
  sessionByDigest(digest: string): Promise<Session | null>;
  currentAccount(actor: SessionIdentity, now: Date): Promise<Account | null>;
  person(personId: string): Promise<Identity | null>;
  latestInvitation(personId: string): Promise<AccountLink | null>;
  hasAccessIdentity(personId: string): Promise<boolean>;
  hasRedeemableLink(
    digest: string,
    kind: LinkKind,
    now: Date,
  ): Promise<boolean>;
}

type CredentialChange = Partial<
  Pick<Account, "passwordHash" | "totpSecret" | "totpPending" | "totpStep">
>;

export interface AccountTransaction extends AccountReader {
  accountById(accountId: string): Promise<LinkedAccount | null>;
  createSession(
    accountId: string,
    digest: string,
    expiresAt: Date,
  ): Promise<void>;
  revokeSession(sessionId: string, now: Date): Promise<void>;
  revokeSessions(accountId: string, now: Date, except?: string): Promise<void>;
  changeCredentials(accountId: string, change: CredentialChange): Promise<void>;
  createAccount(
    personId: string,
    email: string,
    passwordHash: string,
    verifiedForAccess: boolean,
  ): Promise<void>;
  verifyExistingAccount(
    accountId: string,
    email: string,
    passwordHash: string,
  ): Promise<void>;
  linkByDigest(
    digest: string,
  ): Promise<(AccountLink & { person: Identity }) | null>;
  issueLink(
    link: Pick<
      AccountLink,
      "kind" | "personId" | "email" | "issuedByAccessManager" | "expiresAt"
    >,
    digest: string,
    token: string,
  ): Promise<void>;
  revokeLinks(
    personId: string,
    kind: LinkKind,
    now: Date,
    except?: string,
  ): Promise<void>;
  consumeLink(linkId: string, now: Date): Promise<void>;
  attribute(personId: string): void;
  createRecoveryCodes(personId: string, digests: string[]): Promise<void>;
  consumeRecoveryCode(
    personId: string,
    digest: string,
    now: Date,
  ): Promise<boolean>;
  revokeRecoveryCodes(personId: string, now: Date): Promise<void>;
}

/** The caller of a credential command: its address and any old session. */
export type CredentialContext = { ip: string; previousToken?: unknown };

export interface AccountPorts {
  read: AccountReader;
  write<T>(
    actorId: string | null,
    execute: (tx: AccountTransaction) => Promise<T>,
  ): Promise<T>;
  now(): Date;
  /** Stores that the session was used now, unless it was after `before`. */
  touchSession(sessionId: string, now: Date, before: Date): Promise<void>;
  /** Resolves after `ms` milliseconds; used to equalise failure times. */
  pause(ms: number): Promise<void>;
  invitationDeliveryFailed(id: string): Promise<boolean>;
  rateLimit(key: string, limit: number, windowMs: number): Promise<void>;
  passwordMinimum(): number;
  /** Whether powerful accounts must have a second factor. */
  secondFactorEnforced(): boolean;
  hashPassword(password: string): Promise<string>;
  verifyPassword(hash: string | undefined, password: string): Promise<boolean>;
  token(): string;
  digest(value: string): string;
  createTotpSecret(): string;
  createRecoveryCode(): string;
  totpUri(email: string, secret: string): string;
  totpStep(
    email: string,
    secret: string,
    code: string,
    now: Date,
  ): bigint | null;
  readEnrollment(value: string | null): Enrollment | null;
  sealEnrollment(enrollment: Enrollment): string;
  sealSecret(secret: string): string;
  openSecret(value: string): string;
  /**
   * Records in the audit log that the actor looked at the application as
   * somebody else, unless the log has such an entry since the given time.
   */
  logSimulation(actorId: string, personId: string, since: Date): Promise<void>;
  resolveRights(personId: string): Promise<AccountActor["rights"]>;
}
