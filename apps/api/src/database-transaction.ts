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
} as const;

/** The Prisma error code of a known request error, if it is one. */
export function prismaErrorCode(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError
    ? error.code
    : undefined;
}

/** Retry and timeout rules for audited write transactions. */
export const transactionPolicy = {
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  maxAttempts: 5,
  timeout: 30 * second,
  /** Wait before the next attempt, in milliseconds. */
  backoff: (attempt: number) => 15 * (attempt + 1),
} as const;

/**
 * Constraint violations that a concurrent transaction of the owning module
 * can cause and that a retry resolves. Each module lists its own constraints.
 */
const retryableConflicts: Partial<
  Record<DatabaseWriteOwner, readonly string[]>
> = {
  // Two events can confirm the same resource concurrently; the retry sees the
  // other booking and reports a conflict.
  events: ["Booking_confirmed_resource_period_excl"],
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
  if (prismaErrorCode(error) === prismaErrorCodes.serializationFailure)
    return true;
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
