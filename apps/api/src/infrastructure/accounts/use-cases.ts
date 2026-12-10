import {
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import {
  applyAccountIdentityChange,
  createAccountUseCases,
} from "@gemeinde/backend/accounts";
import { UseCaseError } from "@gemeinde/foundation";
import { hash, verify } from "argon2";
import { randomBytes } from "node:crypto";
import { Secret, TOTP } from "otpauth";
import { z } from "zod";
import type { Access } from "../../access";
import type { Auth } from "../../auth";
import type { AppConfig } from "../../config";
import type { Database } from "../../database";
import type { Mail } from "../../mail";
import { digest, hours, newToken, seal, unseal } from "../../primitives";
import {
  accountReader,
  accountTransaction,
  identityChangeTransaction,
} from "./store";
import { accountLinkMail } from "../../mail-kinds";

const enrollment = z.object({
  secret: z.string(),
  sessionId: z.string(),
  expiresAt: z.number(),
});

function generator(email: string, secret: string) {
  return new TOTP({
    issuer: "Gemeindeplanung",
    label: email,
    secret: Secret.fromBase32(secret),
    period: 30,
  });
}

export function createAuth(
  db: Database,
  access: Access,
  config: AppConfig,
  mail: Mail,
): Auth & OnModuleInit & OnModuleDestroy {
  const logger = new Logger("Auth");
  const dummyHash = hash(newToken());
  const appSecret = () => config.env.APP_SECRET;
  let rateCleanup: ReturnType<typeof setInterval> | undefined;

  async function rateLimit(
    key: string,
    limit: number,
    windowMs: number,
    count = 1,
  ) {
    const window = Math.floor(Date.now() / windowMs);
    const id = digest(key + ":" + window);
    const bucket = await db.writeOwned("accounts", null, (tx) =>
      tx.rateBucket.upsert({
        where: { id },
        create: { id, count, expiresAt: new Date((window + 1) * windowMs) },
        update: { count: { increment: count } },
      }),
    );
    if (bucket.count > limit)
      throw new UseCaseError(
        "rate_limited",
        "Zu viele Versuche. Bitte warte einen Moment.",
      );
  }

  const { issueInvitation, ...accounts } = createAccountUseCases({
    read: accountReader((query) => db.readOwned("accounts", query)),
    write: (actorId, execute) =>
      db.writeOwned("accounts", actorId, (tx) =>
        execute(accountTransaction(db, tx, mail)),
      ),
    now: () => new Date(),
    invitationDeliveryFailed: (id) =>
      mail.failed(accountLinkMail.key({ tokenId: id })),
    rateLimit,
    passwordMinimum: () => config.env.PASSWORD_MIN_LENGTH,
    hashPassword: (password) => hash(password),
    verifyPassword: async (encoded, password) =>
      verify(encoded ?? (await dummyHash), password),
    token: newToken,
    digest,
    createTotpSecret: () => new Secret({ size: 20 }).base32,
    createRecoveryCode: () => randomBytes(10).toString("hex"),
    totpUri: (email, secret) => generator(email, secret).toString(),
    totpStep(email, secret, code, now) {
      const delta = generator(email, secret).validate({
        token: code,
        timestamp: +now,
        window: 1,
      });
      return delta === null ? null : BigInt(Math.floor(+now / 30000) + delta);
    },
    readEnrollment(value) {
      if (!value) return null;
      try {
        const pending = enrollment.safeParse(
          JSON.parse(unseal(appSecret(), value)),
        );
        return pending.success ? pending.data : null;
      } catch {
        return null;
      }
    },
    sealEnrollment: (pending) => seal(appSecret(), JSON.stringify(pending)),
    sealSecret: (secret) => seal(appSecret(), secret),
    openSecret: (value) => unseal(appSecret(), value),
    resolveRights: (personId) => access.resolve(personId),
  });

  return {
    ...accounts,
    issueInvitationInTransaction: (command, canManageAccess) =>
      db.joinOwnedWrite("accounts", (tx) =>
        issueInvitation(
          command,
          accountTransaction(db, tx, mail),
          canManageAccess,
        ),
      ),
    requiresAccessVerification: (personId) =>
      db.readOwned(
        "accounts",
        async ({ userAccount }) =>
          !!(await userAccount.findFirst({
            where: { personId, verifiedForAccess: false },
            select: { id: true },
          })),
      ),
    changeIdentityInTransaction: (command) =>
      db.joinOwnedWrite("accounts", (tx) =>
        applyAccountIdentityChange(
          command,
          identityChangeTransaction(tx),
          () => new Date(),
        ),
      ),
    rateLimit,
    onModuleInit() {
      const clean = () => {
        void db
          .pruneRateBuckets(new Date())
          .catch(() =>
            logger.warn(
              "Abgelaufene Zugriffslimits konnten nicht bereinigt werden.",
            ),
          );
      };
      clean();
      rateCleanup = setInterval(clean, hours(1)).unref();
    },
    onModuleDestroy() {
      clearInterval(rateCleanup);
    },
  };
}
