import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import {
  isRetryable,
  prismaErrorCodes,
  runAfterCommit,
  transactionPolicy,
} from "./database-transaction";

const serialization = new Prisma.PrismaClientKnownRequestError("conflict", {
  code: prismaErrorCodes.serializationFailure,
  clientVersion: "test",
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
    expect(isRetryable("resources", race, 0)).toBe(false);
    expect(isRetryable("events", new Error("other"), 0)).toBe(false);
  });
});
