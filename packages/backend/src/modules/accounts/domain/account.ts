import { days, hours, minutes, UseCaseError } from "@gemeinde/foundation";

export const sessionAge = days(14);
/** A session that nobody uses for this long ends before its full age. */
export const sessionIdle = days(3);
/** How exactly the last use is stored, to save a write per request. */
export const sessionTouchInterval = hours(1);
export const resetLinkAge = hours(1);
export const invitationAge = days(7);
export const enrollmentAge = minutes(10);
export const attemptWindow = minutes(15);

export type SessionIdentity = {
  personId: string;
  accountId: string;
  sessionId: string;
  simulation: boolean;
};
export type PersonIdentity = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  archivedAt: Date | null;
};
export type Account = {
  id: string;
  personId: string;
  email: string;
  passwordHash: string;
  verifiedForAccess: boolean;
  archivedAt: Date | null;
  totpSecret: string | null;
  totpPending: string | null;
  totpStep: bigint | null;
};
export type LinkedAccount = Account & { person: PersonIdentity };
export type Identity = PersonIdentity & { account: Account | null };
export type Session = {
  id: string;
  revokedAt: Date | null;
  expiresAt: Date;
  lastUsedAt: Date;
  account: LinkedAccount;
};
export type LinkKind = "INVITATION" | "RESET";
export type AccountLink = {
  id: string;
  kind: LinkKind;
  personId: string;
  email: string;
  issuedByAccessManager: boolean;
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
};
export type Enrollment = {
  secret: string;
  sessionId: string;
  expiresAt: number;
};

export function isSessionToken(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function usableAccount(
  account: LinkedAccount | null,
): account is LinkedAccount {
  return !!account && !account.archivedAt && !account.person.archivedAt;
}

export function activeSession(
  session: Session | null,
  now: Date,
): session is Session {
  return (
    !!session &&
    !session.revokedAt &&
    session.expiresAt > now &&
    +session.lastUsedAt + sessionIdle > +now &&
    usableAccount(session.account)
  );
}

export function activeLink(link: AccountLink, now: Date): boolean {
  return !link.usedAt && !link.revokedAt && link.expiresAt > now;
}

/**
 * Whether the account still signs in with a former address of the person.
 * Whoever reads that mailbox now must not get links to the account.
 */
export const usesFormerAddress = ({ email, person }: LinkedAccount) =>
  email !== person.email;

/**
 * Whether an invitation no longer fits its person: the address changed, or
 * an account exists that only an access manager's invitation may renew.
 */
export function invitationOutdated(
  link: Pick<AccountLink, "email" | "issuedByAccessManager">,
  person: Pick<Identity, "email" | "account">,
) {
  const { account } = person;
  if (person.email !== link.email) return true;
  if (!account) return false;
  return !link.issuedByAccessManager || account.archivedAt !== null;
}

/** Whoever hands out rights can reach all data, so a password is not enough. */
export const needsSecondFactor = (
  rights: readonly { permission: string; level: number }[],
  /** The level from which the right to manage access takes effect. */
  managingLevel: number,
) =>
  rights.some(
    ({ permission, level }) =>
      permission === "access.manage" && level >= managingLevel,
  );

/** Limits repeated sign-ins from an address and from a larger network. */
export const signInLimits = { address: 40, network: 160, account: 12 } as const;

/**
 * The /48 network of an IPv6 client, which one customer may control as a
 * whole. The address is the /64 key of the client; IPv4 has no such network.
 */
export function wideNetwork(address: string) {
  const parts = /^(.+):[^:]+::\/64$/.exec(address);
  return parts?.[1] ? parts[1] + "::/48" : null;
}

export function denied(): never {
  throw new UseCaseError(
    "unauthorized",
    "Anmeldung fehlgeschlagen. Prüfe E-Mail, Passwort und gegebenenfalls den zweiten Faktor.",
  );
}

export function invalidLink(): never {
  throw UseCaseError.invalid("Der Link ist ungültig oder abgelaufen.");
}

export function assertPasswordLength(password: string, minimum: number) {
  if (password.length < minimum)
    throw UseCaseError.invalid(
      `Das Passwort muss mindestens ${minimum} Zeichen lang sein.`,
    );
}
