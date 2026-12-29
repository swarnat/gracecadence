import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import {
  isRetryable,
  isTransactionAbort,
  prismaErrorCodes,
  runAfterCommit,
  transactionPolicy,
} from "./database-transaction";

const serialization = new Prisma.PrismaClientKnownRequestError("conflict", {
  code: prismaErrorCodes.serializationFailure,
  clientVersion: "test",
});

function postgresError(code: string, message: string) {
  return new Prisma.PrismaClientUnknownRequestError(
    `Error occurred during query execution:
ConnectorError(ConnectorError { user_facing_error: None, kind: QueryError(PostgresError { code: "${code}", message: "${message}", severity: "ERROR" }), transient: false })`,
    { clientVersion: "test" },
  );
}
function rawQueryError(code: string) {
  return new Prisma.PrismaClientKnownRequestError("Raw query failed.", {
    code: prismaErrorCodes.rawQueryFailed,
    clientVersion: "test",
    meta: { code },
  });
}

describe("isTransactionAbort", () => {
  it.each([
    serialization,
    postgresError("40P01", "deadlock detected"),
    postgresError("40001", "could not serialize access"),
    rawQueryError("40P01"),
    rawQueryError("40001"),
  ])("recognizes abort %#", (error) => {
    expect(isTransactionAbort(error)).toBe(true);
    expect(isRetryable("resources", error, 0)).toBe(true);
  });

  it.each([
    postgresError("23514", "violates check constraint"),
    postgresError("XX000", "unrelated detail 40P01"),
    rawQueryError("23514"),
    new Error('PostgresError { code: "40P01", message: "deadlock detected" }'),
  ])("leaves other error %# alone", (error) => {
    expect(isTransactionAbort(error)).toBe(false);
    expect(isRetryable("resources", error, 0)).toBe(false);
  });
});

it("retries an overlapping booking for the modules that book along", () => {
  const overlap = postgresError(
    "23P01",
    "Booking_confirmed_resource_period_excl",
  );
  expect(isRetryable("events", overlap, 0)).toBe(true);
  expect(isRetryable("meetings", overlap, 0)).toBe(true);
  expect(isRetryable("resources", overlap, 0)).toBe(true);
  expect(isRetryable("people", overlap, 0)).toBe(false);
});

it("waits a random time that may grow with each attempt", () => {
  const waits = (attempt: number) =>
    Array.from({ length: 200 }, () => transactionPolicy.backoff(attempt));
  expect(new Set(waits(3)).size).toBeGreaterThan(1);
  expect(Math.max(...waits(0))).toBeLessThanOrEqual(30);
  expect(Math.max(...waits(7))).toBeLessThanOrEqual(240);
  expect(Math.min(...waits(0))).toBeGreaterThan(0);
});

describe("runAfterCommit", () => {
  it("runs every effect even if one throws, and never throws itself", () => {
    const log = { error: vi.fn() };
    const first = vi.fn();
    const last = vi.fn();
    expect(() => {
      runAfterCommit(
        [
          first,
          () => {
            throw new Error("boom");
          },
          last,
        ],
        log,
      );
    }).not.toThrow();
    expect(first).toHaveBeenCalledOnce();
    expect(last).toHaveBeenCalledOnce();
    expect(log.error).toHaveBeenCalledOnce();
  });
});

describe("isRetryable", () => {
  it("retries serialization failures until the attempt limit", () => {
    expect(isRetryable("people", serialization, 0)).toBe(true);
    expect(
      isRetryable("people", serialization, transactionPolicy.maxAttempts - 1),
    ).toBe(false);
  });

  it("retries registered constraint conflicts only for their owner", () => {
    const race = new Error(
      'violates exclusion constraint "Booking_confirmed_resource_period_excl"',
    );
    expect(isRetryable("events", race, 0)).toBe(true);
    expect(isRetryable("people", race, 0)).toBe(false);
    expect(isRetryable("events", new Error("other"), 0)).toBe(false);
  });
});
