import { describe, expect, it, vi } from "vitest";
import {
  limited,
  rateLimitKey,
  rateLimits,
  unknownClient,
} from "./rate-limits";

describe("rate limits of public queries", () => {
  it("counts every call in the client address bucket before running it", async () => {
    const calls: string[] = [];
    const rateLimit = vi.fn((key: string) => {
      calls.push("limit " + key);
      return Promise.resolve();
    });
    const handler = limited(
      rateLimit,
      rateLimits.calendarFeed,
      (_context: { ip?: string }, token: string) => {
        calls.push("run " + token);
        return Promise.resolve(token);
      },
    );
    await expect(handler({ ip: "192.0.2.1" }, "abc")).resolves.toBe("abc");
    expect(rateLimit).toHaveBeenCalledWith(
      "calendar-feed:192.0.2.1",
      rateLimits.calendarFeed.limit,
      rateLimits.calendarFeed.windowMs,
    );
    expect(calls).toEqual(["limit calendar-feed:192.0.2.1", "run abc"]);
  });

  it("does not run the query once the limit is exceeded", async () => {
    const run = vi.fn();
    const handler = limited(
      () => Promise.reject(new Error("limit")),
      rateLimits.swapLink,
      run,
    );
    await expect(handler({ ip: "192.0.2.1" }, {})).rejects.toThrow("limit");
    expect(run).not.toHaveBeenCalled();
  });

  it("puts requests without an address into a named shared bucket", () => {
    expect(rateLimitKey(rateLimits.publicFile, undefined)).toBe(
      "public-documents:" + unknownClient,
    );
    expect(rateLimitKey(rateLimits.publicFile, "")).toBe(
      "public-documents:" + unknownClient,
    );
  });
});
