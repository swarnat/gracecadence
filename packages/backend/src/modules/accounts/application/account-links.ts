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
import { parseInput, requireFound, UseCaseError } from "@gemeinde/foundation";
import {
  activeLink,
  assertPasswordLength,
  attemptWindow,
  invalidLink,
  invitationOutdated,
  invitationAge,
  resetLinkAge,
  usableAccount,
  usesFormerAddress,
  type LinkKind,
} from "../domain/account.js";
import type {
  AccountPorts,
  AccountTransaction,
  CredentialContext,
} from "./ports.js";

type InvitationStatus = {
  email: string;
  createdAt: Date | null;
  expiresAt: Date | null;
  state: "ACCEPTED" | "EXPIRED" | "OPEN" | "FAILED" | "VERIFICATION_REQUIRED";
  requiresVerification?: boolean;
  hasAccount: boolean;
  /** The address the account signs in with, if the person has another one. */
  loginEmail: string | null;
};

type IssuedLink = {
  kind: LinkKind;
  personId: string;
  email: string;
  issuedByAccessManager?: boolean;
};
type RedeemableLink = NonNullable<
  Awaited<ReturnType<AccountTransaction["linkByDigest"]>>
>;
type Redemption = { record: RedeemableLink; passwordHash: string; now: Date };

async function issue(
  port: AccountPorts,
  tx: AccountTransaction,
  { kind, personId, email, issuedByAccessManager = false }: IssuedLink,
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

async function acceptLinkedInvitation(
  tx: AccountTransaction,
  { record, passwordHash, now }: Redemption,
) {
  if (
    !record.issuedByAccessManager &&
    (await tx.hasAccessIdentity(record.personId))
  )
    throw UseCaseError.invalid(
      "Für diese Identität ist eine Einladung der Rechteverwaltung erforderlich.",
    );
  if (invitationOutdated(record, record.person))
    throw UseCaseError.conflict("Die Einladung passt nicht mehr zur Person.");
  const account = record.person.account;
  if (!account) {
    await tx.createAccount(
      record.personId,
      record.email,
      passwordHash,
      record.issuedByAccessManager,
    );
    return;
  }
  await tx.verifyExistingAccount(account.id, record.email, passwordHash);
  await tx.revokeSessions(account.id, now);
  await tx.revokeRecoveryCodes(record.personId, now);
  await tx.revokeLinks(record.personId, "RESET", now);
}

async function resetLinkedPassword(
  tx: AccountTransaction,
  { record, passwordHash, now }: Redemption,
) {
  const account = record.person.account;
  if (
    !account ||
    account.archivedAt ||
    account.email !== record.email ||
    account.email !== record.person.email
  )
    throw UseCaseError.invalid("Der Link ist ungültig.");
  await tx.changeCredentials(account.id, { passwordHash, totpPending: null });
  await tx.revokeSessions(account.id, now);
  await tx.revokeLinks(record.personId, "RESET", now, record.id);
}

async function redeem(
  port: AccountPorts,
  kind: LinkKind,
  { data, ip }: { data: ResetPasswordCommand["input"]; ip: string },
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
    const redemption = { record, passwordHash, now };
    if (kind === "INVITATION") await acceptLinkedInvitation(tx, redemption);
    else await resetLinkedPassword(tx, redemption);
    await tx.consumeLink(record.id, now);
  });
}

async function requestPasswordReset(
  port: AccountPorts,
  command: RequestPasswordResetCommand,
  ip: string,
) {
  const { email } = parseInput(requestPasswordResetCommand, command).input;
  await port.rateLimit("reset-ip:" + ip, 20, resetLinkAge);
  // Over the address limit, the request is dropped silently. Strangers
  // cannot block a reset with visible errors or flood the inbox.
  try {
    await port.rateLimit("reset-address:" + email, 5, resetLinkAge);
  } catch (error) {
    if (error instanceof UseCaseError && error.code === "rate_limited") return;
    throw error;
  }
  await port.write(null, async (tx) => {
    const account = await tx.accountByEmail(email);
    if (usableAccount(account) && !usesFormerAddress(account))
      await issue(port, tx, {
        kind: "RESET",
        personId: account.personId,
        email: account.email,
      });
  });
}

async function issueInvitation(
  port: AccountPorts,
  command: IssueInvitationCommand,
  { tx, canManageAccess }: { tx: AccountTransaction; canManageAccess: boolean },
) {
  const { personId, confirmedEmail } = parseInput(
    issueInvitationCommand,
    command,
  );
  const person = requireFound(await tx.person(personId));
  if (!canManageAccess && (await tx.hasAccessIdentity(personId)))
    throw UseCaseError.forbidden(
      "Für Änderungen an dieser Identität fehlt die Rechteverwaltung.",
    );
  if (!person.email)
    throw UseCaseError.invalid("Die Person braucht eine E-Mail-Adresse.");
  // Accepting it sets up the account anew: address, password, second factor.
  if (person.account && (!canManageAccess || person.account.archivedAt))
    throw UseCaseError.conflict("Für diese Person besteht bereits ein Konto.");
  // Somebody else may have changed the address since the sender checked it.
  if (person.account && confirmedEmail !== person.email)
    throw UseCaseError.conflict(
      "Die E-Mail-Adresse der Person hat sich geändert. Lade die Seite neu und prüfe die Adresse.",
    );
  const accountAtAddress = await tx.accountByEmail(person.email);
  if (accountAtAddress && accountAtAddress.id !== person.account?.id)
    throw UseCaseError.conflict(
      "Die E-Mail-Adresse ist bereits mit einem Konto verknüpft.",
    );
  await issue(port, tx, {
    kind: "INVITATION",
    personId,
    email: person.email,
    issuedByAccessManager: canManageAccess,
  });
}

async function invitationState(
  port: AccountPorts,
  link: NonNullable<
    Awaited<ReturnType<AccountPorts["read"]["latestInvitation"]>>
  >,
  invalidIdentity: boolean,
): Promise<InvitationStatus["state"]> {
  if (link.usedAt) return "ACCEPTED";
  if (!activeLink(link, port.now()) || invalidIdentity) return "EXPIRED";
  return (await port.invitationDeliveryFailed(link.id)) ? "FAILED" : "OPEN";
}

async function getInvitationStatus(
  port: AccountPorts,
  query: GetInvitationStatusQuery,
): Promise<InvitationStatus | null> {
  const person = await port.read.person(query.personId);
  const account = person?.account;
  const requiresVerification = account?.verifiedForAccess === false;
  const access = {
    requiresVerification,
    hasAccount: !!account,
    loginEmail:
      account && account.email !== person.email ? account.email : null,
  };
  const link = await port.read.latestInvitation(query.personId);
  if (!link) {
    if (!account) return null;
    return {
      email: person.email ?? account.email,
      createdAt: null,
      expiresAt: null,
      state: requiresVerification ? "VERIFICATION_REQUIRED" : "ACCEPTED",
      ...access,
    };
  }
  const invalidIdentity =
    !link.issuedByAccessManager &&
    (await port.read.hasAccessIdentity(query.personId));
  return {
    email: link.email,
    ...access,
    createdAt: link.createdAt,
    expiresAt: link.expiresAt,
    state: await invitationState(port, link, invalidIdentity),
  };
}

export function accountLinks(port: AccountPorts) {
  return {
    getPasswordPolicy(query: GetPasswordPolicyQuery) {
      parseInput(getPasswordPolicyQuery, query);
      return { minLength: port.passwordMinimum() };
    },
    requestPasswordReset: (
      { ip }: CredentialContext,
      command: RequestPasswordResetCommand,
    ) => requestPasswordReset(port, command, ip),
    issueInvitation: (
      command: IssueInvitationCommand,
      tx: AccountTransaction,
      canManageAccess: boolean,
    ) => issueInvitation(port, command, { tx, canManageAccess }),
    getInvitationStatus: (query: GetInvitationStatusQuery) =>
      getInvitationStatus(port, query),
    resetPassword: ({ ip }: CredentialContext, command: ResetPasswordCommand) =>
      redeem(port, "RESET", {
        data: parseInput(resetPasswordCommand, command).input,
        ip,
      }),
    acceptInvitation: (
      { ip }: CredentialContext,
      command: AcceptInvitationCommand,
    ) =>
      redeem(port, "INVITATION", {
        data: parseInput(acceptInvitationCommand, command).input,
        ip,
      }),
  };
}
