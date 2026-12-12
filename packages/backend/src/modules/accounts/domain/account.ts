import { days, hours, minutes, UseCaseError } from "@gemeinde/foundation";

export const sessionAge = days(14);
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
    usableAccount(session.account)
  );
}

export function activeLink(link: AccountLink, now: Date): boolean {
  return !link.usedAt && !link.revokedAt && link.expiresAt > now;
}

/**
 * Whether an invitation no longer fits its person: the address changed, or
 * an account exists that only an access manager's invitation may verify.
 */
export function invitationOutdated(
  link: Pick<AccountLink, "email" | "issuedByAccessManager">,
  person: Pick<Identity, "email" | "account">,
) {
  const { account } = person;
  if (person.email !== link.email) return true;
  if (!account) return false;
  return (
    !link.issuedByAccessManager ||
    account.verifiedForAccess ||
    account.archivedAt !== null
  );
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
