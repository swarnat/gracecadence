import { setTimeout as sleep } from "node:timers/promises";
import {
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import {
  applyAccountIdentityChange,
  createAccountUseCases,
} from "@gemeinde/backend/accounts";
import { second, UseCaseError } from "@gemeinde/foundation";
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

type AccountPorts = Parameters<typeof createAccountUseCases>[0];
interface AuthDeps {
  readonly db: Database;
  readonly access: Access;
  readonly config: AppConfig;
  readonly mail: Mail;
  readonly logSimulation: AccountPorts["logSimulation"];
}

const enrollment = z.object({
  secret: z.string(),
  sessionId: z.string(),
  expiresAt: z.number(),
});

/** Seconds per TOTP code. */
const totpPeriod = 30;

function generator(email: string, secret: string) {
  return new TOTP({
    issuer: "Gemeindeplanung",
    label: email,
    secret: Secret.fromBase32(secret),
    period: totpPeriod,
  });
}

/** The TOTP time step a code belongs to, or null when it does not match. */
function totpStep(email: string, secret: string, code: string, now: Date) {
  const delta = generator(email, secret).validate({
    token: code,
    timestamp: +now,
    window: 1,
  });
  return delta === null
    ? null
    : BigInt(Math.floor(+now / (totpPeriod * second)) + delta);
}

function readEnrollment(appSecret: string, value: string | null | undefined) {
  if (!value) return null;
  try {
    const pending = enrollment.safeParse(JSON.parse(unseal(appSecret, value)));
    return pending.success ? pending.data : null;
  } catch {
    return null;
  }
}

/** Counts attempts per key and time window; raises `rate_limited` above the limit. */
function rateLimiter(db: Database) {
  return async (key: string, limit: number, windowMs: number, count = 1) => {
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
  };
}

/** Password hashing with a dummy hash, so unknown accounts take as long. */
function passwords() {
  const dummyHash = hash(newToken());
  return {
    hashPassword: (password: string) => hash(password),
    verifyPassword: async (encoded: string | undefined, password: string) =>
      verify(encoded ?? (await dummyHash), password),
  };
}

function secrets(config: AppConfig) {
  const appSecret = () => config.env.APP_SECRET;
  return {
    createTotpSecret: () => new Secret({ size: 20 }).base32,
    createRecoveryCode: () => randomBytes(10).toString("hex"),
    totpUri: (email: string, secret: string) =>
      generator(email, secret).toString(),
    totpStep,
    readEnrollment: (value: string | null | undefined) =>
      readEnrollment(appSecret(), value),
    sealEnrollment: (pending: z.infer<typeof enrollment>) =>
      seal(appSecret(), JSON.stringify(pending)),
    sealSecret: (secret: string) => seal(appSecret(), secret),
    openSecret: (value: string) => unseal(appSecret(), value),
  };
}

function accountPorts(
  { db, access, config, mail, logSimulation }: AuthDeps,
  rateLimit: AccountPorts["rateLimit"],
): AccountPorts {
  return {
    read: accountReader((query) => db.readOwned("accounts", query)),
    write: (actorId, execute) =>
      db.writeOwned("accounts", actorId, (tx) =>
        execute(accountTransaction(db, tx, mail)),
      ),
    now: () => new Date(),
    touchSession: (...use) => db.touchSession(...use),
    pause: (ms) => sleep(ms),
    invitationDeliveryFailed: (id) =>
      mail.failed(accountLinkMail.key({ tokenId: id })),
    rateLimit,
    passwordMinimum: () => config.env.PASSWORD_MIN_LENGTH,
    secondFactorEnforced: () => config.enforcesSecondFactor,
    ...passwords(),
    token: newToken,
    digest,
    ...secrets(config),
    logSimulation,
    resolveRights: (personId) => access.resolve(personId),
  };
}

/** Removes expired rate buckets now and every hour until the module stops. */
function rateBucketCleanup(db: Database) {
  const logger = new Logger("Auth");
  let timer: ReturnType<typeof setInterval> | undefined;
  const clean = () => {
    void db
      .pruneRateBuckets(new Date())
      .catch(() =>
        logger.warn(
          "Abgelaufene Zugriffslimits konnten nicht bereinigt werden.",
        ),
      );
  };
  return {
    onModuleInit() {
      clean();
      timer = setInterval(clean, hours(1)).unref();
    },
    onModuleDestroy() {
      clearInterval(timer);
    },
  };
}

function requiresAccessVerification(db: Database, personId: string) {
  return db.readOwned(
    "accounts",
    async ({ userAccount }) =>
      !!(await userAccount.findFirst({
        where: { personId, verifiedForAccess: false },
        select: { id: true },
      })),
  );
}

export function createAuth(
  deps: AuthDeps,
): Auth & OnModuleInit & OnModuleDestroy {
  const { db, mail } = deps;
  const rateLimit = rateLimiter(db);
  const { issueInvitation, ...accounts } = createAccountUseCases(
    accountPorts(deps, rateLimit),
  );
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
      requiresAccessVerification(db, personId),
    changeIdentityInTransaction: (command) =>
      db.joinOwnedWrite("accounts", (tx) =>
        applyAccountIdentityChange(
          command,
          identityChangeTransaction(tx),
          () => new Date(),
        ),
      ),
    rateLimit,
    ...rateBucketCleanup(db),
  };
}
