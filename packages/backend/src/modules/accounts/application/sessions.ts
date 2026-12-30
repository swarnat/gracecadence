import { permissions } from "@gemeinde/contracts/access";
import {
  actor,
  signInCommand,
  signOutCommand,
  type AccountActor,
  type SignInCommand,
  type SignOutCommand,
} from "@gemeinde/contracts/accounts";
import {
  parseInput,
  requireAllowed,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";
import {
  activeSession,
  attemptWindow,
  denied,
  isSessionToken,
  needsSecondFactor,
  sessionAge,
  sessionTouchInterval,
  signInLimits,
  usableAccount,
  wideNetwork,
  type Account,
  type PersonIdentity,
  type SessionIdentity,
} from "../domain/account.js";
import {
  maySimulate,
  simulatedPersonId,
  simulationLogInterval,
} from "../domain/simulation.js";
import type { AccountPorts, CredentialContext } from "./ports.js";
import { consumeFactor } from "./totp.js";
import { withUniformFailureTime } from "./uniform-failure.js";

async function revoke(port: AccountPorts, raw: unknown) {
  if (!isSessionToken(raw)) return;
  const session = await port.read.sessionByDigest(port.digest(raw));
  if (session)
    await port.write(session.account.personId, (tx) =>
      tx.revokeSession(session.id, port.now()),
    );
}

async function actorFor(
  port: AccountPorts,
  person: PersonIdentity,
  session: { account: Account | null; sessionId: string; simulation: boolean },
): Promise<AccountActor> {
  const { account, sessionId, simulation } = session;
  const rights = await port.resolveRights(person.id);
  const totpEnabled = !!account?.totpSecret;
  return {
    personId: person.id,
    accountId: account?.id ?? "",
    sessionId,
    simulation,
    name: person.firstName + " " + person.lastName,
    totpEnabled,
    secondFactorMissing:
      port.secondFactorEnforced() &&
      !simulation &&
      !totpEnabled &&
      needsSecondFactor(rights, permissions["access.manage"].level),
    rights,
  };
}

/** Checks address limits and the password; returns the usable account. */
async function verifyPassword(
  port: AccountPorts,
  { email, password }: SignInCommand["credentials"],
  ip: string,
) {
  await port.rateLimit("login-ip:" + ip, signInLimits.address, attemptWindow);
  const network = wideNetwork(ip);
  if (network)
    await port.rateLimit(
      "login-network:" + network,
      signInLimits.network,
      attemptWindow,
    );
  await port.rateLimit(
    "login-account:" + JSON.stringify([email, ip]),
    signInLimits.account,
    attemptWindow,
  );
  const account = await port.read.accountByEmail(email);
  const valid = await port.verifyPassword(account?.passwordHash, password);
  if (!valid || !usableAccount(account)) denied();
  // Only reachable with the correct password: second-factor guesses share
  // one limit per account, independent of the client address.
  // Use the ordinary sign-in failure to preserve its response and delay.
  if (account.totpSecret) {
    try {
      await port.rateLimit(
        "login-factor:" + account.id,
        signInLimits.account,
        attemptWindow,
      );
    } catch (error) {
      if (error instanceof UseCaseError && error.code === "rate_limited")
        denied();
      throw error;
    }
  }
  return account;
}

async function signIn(
  port: AccountPorts,
  command: SignInCommand,
  context: CredentialContext,
) {
  const credentials = parseInput(signInCommand, command).credentials;
  const account = await verifyPassword(port, credentials, context.ip);
  const raw = port.token();
  await port.write(account.personId, async (tx) => {
    const current = await tx.accountById(account.id);
    if (
      !usableAccount(current) ||
      current.passwordHash !== account.passwordHash
    )
      denied();
    if (current.totpSecret)
      await consumeFactor(tx, port, current, credentials.code);
    await tx.createSession(
      current.id,
      port.digest(raw),
      new Date(+port.now() + sessionAge),
    );
  });
  await revoke(port, context.previousToken);
  return raw;
}

async function simulateAccount(
  port: AccountPorts,
  original: AccountActor,
  personId: string,
) {
  const person = requireFound(await port.read.person(personId));
  const simulated = await actorFor(port, person, {
    account: person.account,
    sessionId: original.sessionId,
    simulation: true,
  });
  if (!maySimulate(original.rights, simulated.rights))
    throw UseCaseError.forbidden(
      "Diese Person hat Rechte, die du selbst nicht hast. Die Simulation ist daher nicht möglich.",
    );
  await port.logSimulation(
    original.personId,
    personId,
    new Date(+port.now() - simulationLogInterval),
  );
  return {
    ...simulated,
    personId: simulatedPersonId,
    accountId: original.accountId,
    totpEnabled: false,
  };
}

export function sessions(port: AccountPorts) {
  return {
    signIn: (context: CredentialContext, command: SignInCommand) =>
      withUniformFailureTime(port, () => signIn(port, command, context)),
    signOut: async (context: CredentialContext, command: SignOutCommand) => {
      parseInput(signOutCommand, command);
      await revoke(port, context.previousToken);
    },
    /**
     * The actor of an active session token, or null. A request that a page
     * sends by itself in the background does not keep the session alive.
     */
    async resolveSession(raw: unknown, background = false) {
      if (!isSessionToken(raw)) return null;
      const session = await port.read.sessionByDigest(port.digest(raw));
      const now = port.now();
      if (!activeSession(session, now)) return null;
      const outdated = new Date(+now - sessionTouchInterval);
      if (!background && session.lastUsedAt <= outdated)
        await port.touchSession(session.id, now, outdated);
      return actorFor(port, session.account.person, {
        account: session.account,
        sessionId: session.id,
        simulation: false,
      });
    },
    /** Whether the actor's session is still active and not simulated. */
    async isCurrentSession(actor: SessionIdentity) {
      return (
        !actor.simulation &&
        !!(await port.read.currentAccount(actor, port.now()))
      );
    },
    getCurrentAccount: (current: AccountActor) => actor.parse(current),
    /**
     * The read-only actor with the rights of another person, but without
     * access to what belongs to them.
     */
    async simulateAccount(
      original: AccountActor,
      personId: string,
      allowed: boolean,
    ) {
      requireAllowed(allowed && !original.simulation);
      return simulateAccount(port, original, personId);
    },
  };
}
