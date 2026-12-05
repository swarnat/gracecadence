import {
  confirmTotpEnrollmentCommand,
  disableTotpCommand,
  startTotpEnrollmentCommand,
  type ConfirmTotpEnrollmentCommand,
  type DisableTotpCommand,
  type StartTotpEnrollmentCommand,
} from "@gemeinde/contracts/accounts";
import { UseCaseError } from "@gemeinde/foundation";
import {
  attemptWindow,
  denied,
  enrollmentAge,
  type Account,
  type SessionIdentity,
} from "../domain/account.js";
import { input } from "./input.js";
import type { AccountPorts, AccountTransaction } from "./ports.js";

async function currentAccount(
  tx: AccountTransaction,
  actor: SessionIdentity,
  now: Date,
) {
  if (actor.simulation) denied();
  const account = await tx.currentAccount(actor, now);
  if (!account) denied();
  return account;
}

export async function consumeFactor(
  tx: AccountTransaction,
  port: AccountPorts,
  account: Account,
  code?: string,
) {
  if (!code || !account.totpSecret) denied();
  const now = port.now();
  if (/^\d{6}$/.test(code)) {
    const secret = port.openSecret(account.totpSecret);
    const step = port.totpStep(account.email, secret, code, now);
    if (
      step === null ||
      (account.totpStep !== null && step <= account.totpStep)
    )
      denied();
    await tx.changeCredentials(account.id, { totpStep: step });
  } else if (
    !(await tx.consumeRecoveryCode(account.personId, port.digest(code), now))
  ) {
    denied();
  }
}

export function totp(port: AccountPorts) {
  const limit = (actor: SessionIdentity) =>
    port.rateLimit("totp:" + actor.personId, 12, attemptWindow);

  return {
    async startTotpEnrollment(
      command: StartTotpEnrollmentCommand,
      actor: SessionIdentity,
    ) {
      const { password } = input(startTotpEnrollmentCommand, command).input;
      await limit(actor);
      const secret = port.createTotpSecret();
      return port.write(actor.personId, async (tx) => {
        const account = await currentAccount(tx, actor, port.now());
        if (!(await port.verifyPassword(account.passwordHash, password)))
          denied();
        if (account.totpSecret)
          throw new UseCaseError(
            "conflict",
            "Der zweite Faktor ist bereits aktiv.",
          );
        await tx.changeCredentials(account.id, {
          totpPending: port.sealEnrollment({
            secret,
            sessionId: actor.sessionId,
            expiresAt: +port.now() + enrollmentAge,
          }),
        });
        return { secret, uri: port.totpUri(account.email, secret) };
      });
    },
    async confirmTotpEnrollment(
      command: ConfirmTotpEnrollmentCommand,
      actor: SessionIdentity,
    ) {
      const { code } = input(confirmTotpEnrollmentCommand, command).input;
      await limit(actor);
      const codes = Array.from({ length: 10 }, () => port.createRecoveryCode());
      await port.write(actor.personId, async (tx) => {
        const now = port.now();
        const account = await currentAccount(tx, actor, now);
        const pending = port.readEnrollment(account.totpPending);
        if (
          !pending ||
          pending.expiresAt <= +now ||
          pending.sessionId !== actor.sessionId ||
          account.totpSecret
        )
          throw new UseCaseError("invalid", "Starte zuerst die Einrichtung.");
        const step = port.totpStep(account.email, pending.secret, code, now);
        if (step === null) denied();
        await tx.changeCredentials(account.id, {
          totpSecret: port.sealSecret(pending.secret),
          totpPending: null,
          totpStep: step,
        });
        await tx.createRecoveryCodes(
          actor.personId,
          codes.map((value) => port.digest(value)),
        );
        await tx.revokeSessions(actor.accountId, now, actor.sessionId);
      });
      return { codes };
    },
    async disableTotp(command: DisableTotpCommand, actor: SessionIdentity) {
      const { password, code } = input(disableTotpCommand, command).input;
      await limit(actor);
      await port.write(actor.personId, async (tx) => {
        const account = await currentAccount(tx, actor, port.now());
        if (
          !(await port.verifyPassword(account.passwordHash, password)) ||
          !account.totpSecret
        )
          denied();
        await consumeFactor(tx, port, account, code);
        await tx.changeCredentials(account.id, {
          totpSecret: null,
          totpPending: null,
          totpStep: null,
        });
        const now = port.now();
        await tx.revokeRecoveryCodes(actor.personId, now);
        await tx.revokeSessions(actor.accountId, now, actor.sessionId);
      });
    },
  };
}
