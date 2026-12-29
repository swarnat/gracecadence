import { randomInt } from "node:crypto";
import { Logger } from "@nestjs/common";
import { second } from "@gemeinde/foundation";
import { Prisma } from "@prisma/client";
import type { DatabaseWriteOwner } from "./database-model-owners";

/** Prisma error codes the API reacts to. */
export const prismaErrorCodes = {
  uniqueConstraint: "P2002",
  foreignKeyConstraint: "P2003",
  recordNotFound: "P2025",
  serializationFailure: "P2034",
  rawQueryFailed: "P2010",
} as const;

/** The Prisma error code of a known request error, if it is one. */
export function prismaErrorCode(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError
    ? error.code
    : undefined;
}

/** SQLSTATEs of a serialization failure and a deadlock. */
const abortStates = ["40001", "40P01"];

/**
 * Whether PostgreSQL aborted the transaction because of a concurrent one.
 * Nothing was stored then, so running it again is safe.
 */
export function isTransactionAbort(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError)
    return (
      error.code === prismaErrorCodes.serializationFailure ||
      // Raw queries, such as those of pg-boss, keep the SQLSTATE in metadata.
      (error.code === prismaErrorCodes.rawQueryFailed &&
        abortStates.includes(String(error.meta?.code)))
    );
  // Prisma 6 exposes other SQLSTATEs only in the connector message.
  return (
    error instanceof Prisma.PrismaClientUnknownRequestError &&
    abortStates.some((state) =>
      error.message.includes(`QueryError(PostgresError { code: "${state}",`),
    )
  );
}

/** Upper bounds of the first and of any wait, in milliseconds. */
const firstBackoff = 30;
const longestBackoff = 240;

/** Retry and timeout rules for audited write transactions. */
export const transactionPolicy = {
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  maxAttempts: 8,
  timeout: 30 * second,
  /**
   * Wait before the next attempt, in milliseconds. The random part keeps
   * transactions that aborted each other from colliding again in step.
   */
  backoff: (attempt: number) =>
    randomInt(1, Math.min(firstBackoff * 2 ** attempt, longestBackoff) + 1),
} as const;

const bookingOverlap = "Booking_confirmed_resource_period_excl";

/**
 * Constraint violations that a concurrent transaction of the owning module
 * can cause and that a retry resolves. Each module lists its own constraints.
 */
const retryableConflicts: Partial<
  Record<DatabaseWriteOwner, readonly string[]>
> = {
  // Several writes can confirm the same resource concurrently; the retry sees
  // the other booking and requests the resource or reports the conflict.
  events: [bookingOverlap],
  meetings: [bookingOverlap],
  resources: [bookingOverlap],
};

/** Whether a failed write transaction may be attempted again. */
export function isRetryable(
  owner: DatabaseWriteOwner,
  error: unknown,
  attempt: number,
) {
  if (attempt + 1 >= transactionPolicy.maxAttempts) return false;
  if (
    owner === "plugins" &&
    prismaErrorCode(error) === prismaErrorCodes.uniqueConstraint
  )
    return true;
  if (isTransactionAbort(error)) return true;
  return (
    error instanceof Error &&
    (retryableConflicts[owner] ?? []).some((name) =>
      error.message.includes(name),
    )
  );
}

const logger = new Logger("Database");

/**
 * Runs the effects of a committed transaction. The data is already stored,
 * so a failing effect is logged and neither stops the others nor the caller.
 */
export function runAfterCommit(
  effects: readonly (() => void)[],
  log: Pick<Logger, "error"> = logger,
) {
  for (const effect of effects) {
    try {
      effect();
    } catch (error) {
      log.error({
        message: "Folgeaktion nach dem Speichern fehlgeschlagen.",
        error: error instanceof Error ? error.name : "Unknown",
        stack: error instanceof Error ? error.stack : undefined,
      });
    }
  }
}
