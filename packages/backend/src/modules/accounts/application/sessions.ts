import {
  signInCommand,
  signOutCommand,
  type AccountActor,
  type CheckSessionQuery,
  type GetCurrentAccountQuery,
  type ResolveSessionQuery,
  type SignInCommand,
  type SignOutCommand,
  type SimulateAccountQuery,
} from "@gemeinde/contracts/accounts";
import { UseCaseError } from "@gemeinde/foundation";
import {
  activeSession,
  attemptWindow,
  denied,
  isSessionToken,
  sessionAge,
  usableAccount,
  type Account,
  type PersonIdentity,
  type SessionIdentity,
} from "../domain/account.js";
import { maySimulate } from "../domain/simulation.js";
import type { AccountPorts } from "./ports.js";
import { consumeFactor } from "./totp.js";
import { input } from "./input.js";

export function sessions(port: AccountPorts) {
  async function revoke(raw: unknown) {
    if (!isSessionToken(raw)) return;
    const session = await port.read.sessionByDigest(port.digest(raw));
    if (session)
      await port.write(session.account.personId, (tx) =>
        tx.revokeSession(session.id, port.now()),
      );
  }

  async function actor(
    person: PersonIdentity,
    account: Account | null,
    sessionId: string,
    simulation: boolean,
  ): Promise<AccountActor> {
    return {
      personId: person.id,
      accountId: account?.id ?? "",
      sessionId,
      simulation,
      name: person.firstName + " " + person.lastName,
      totpEnabled: !!account?.totpSecret,
      rights: await port.resolveRights(person.id),
    };
  }

  return {
    async signIn(
      command: SignInCommand,
      context: { ip: string; previousToken: unknown },
    ) {
      const { email, password, code } = input(
        signInCommand,
        command,
      ).credentials;
      await port.rateLimit("login-ip:" + context.ip, 40, attemptWindow);
      await port.rateLimit(
        "login-account:" + JSON.stringify([email, context.ip]),
        12,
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
          await port.rateLimit("login-factor:" + account.id, 12, attemptWindow);
        } catch (error) {
          if (error instanceof UseCaseError && error.code === "rate_limited")
            denied();
          throw error;
        }
      }

      const raw = port.token();
      await port.write(account.personId, async (tx) => {
        const current = await tx.accountById(account.id);
        if (
          !usableAccount(current) ||
          current.passwordHash !== account.passwordHash
        )
          denied();
        if (current.totpSecret) await consumeFactor(tx, port, current, code);
        await tx.createSession(
          current.id,
          port.digest(raw),
          new Date(+port.now() + sessionAge),
        );
      });
      await revoke(context.previousToken);
      return raw;
    },
    async signOut(command: SignOutCommand, raw: unknown) {
      input(signOutCommand, command);
      await revoke(raw);
    },
    async resolveSession(_query: ResolveSessionQuery, raw: unknown) {
      if (!isSessionToken(raw)) return null;
      const session = await port.read.sessionByDigest(port.digest(raw));
      if (!activeSession(session, port.now())) return null;
      return actor(session.account.person, session.account, session.id, false);
    },
    async isCurrentSession(_query: CheckSessionQuery, actor: SessionIdentity) {
      return (
        !actor.simulation &&
        !!(await port.read.currentAccount(actor, port.now()))
      );
    },
    getCurrentAccount(_query: GetCurrentAccountQuery, actor: AccountActor) {
      const { personId, name, rights, simulation, totpEnabled } = actor;
      return { personId, name, rights, simulation, totpEnabled };
    },
    async simulateAccount(
      query: SimulateAccountQuery,
      original: AccountActor,
      allowed: boolean,
    ) {
      if (!allowed || original.simulation)
        throw new UseCaseError(
          "forbidden",
          "Für diese Aktion fehlt die Berechtigung.",
        );
      const person = await port.read.person(query.personId);
      if (!person)
        throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
      const simulated = await actor(
        person,
        person.account,
        original.sessionId,
        true,
      );
      if (!maySimulate(original.rights, simulated.rights))
        throw new UseCaseError(
          "forbidden",
          "Diese Person hat Rechte, die du selbst nicht hast. Die Simulation ist daher nicht möglich.",
        );
      return { ...simulated, accountId: original.accountId };
    },
  };
}
