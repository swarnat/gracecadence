import { describe, expect, it, vi } from "vitest";
import {
  limited,
  rateLimitKey,
  rateLimits,
  unknownClient,
} from "./rate-limits";

describe("Zugriffslimits öffentlicher Abfragen", () => {
  it("zählt jeden Aufruf im Bucket der Client-Adresse, bevor er ausgeführt wird", async () => {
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

  it("führt die Abfrage nach überschrittenem Limit nicht aus", async () => {
    const run = vi.fn();
    const handler = limited(
      () => Promise.reject(new Error("limit")),
      rateLimits.swapLink,
      run,
    );
    await expect(handler({ ip: "192.0.2.1" }, {})).rejects.toThrow("limit");
    expect(run).not.toHaveBeenCalled();
  });

  it("legt Anfragen ohne Adresse in einen benannten gemeinsamen Bucket", () => {
    expect(rateLimitKey(rateLimits.publicFile, undefined)).toBe(
      "public-documents:" + unknownClient,
    );
    expect(rateLimitKey(rateLimits.publicFile, "")).toBe(
      "public-documents:" + unknownClient,
    );
  });
});
