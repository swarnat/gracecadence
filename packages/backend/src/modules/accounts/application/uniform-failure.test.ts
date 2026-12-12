import { UseCaseError } from "@gemeinde/foundation";
import { describe, expect, it, vi } from "vitest";
import {
  failedSignInDuration,
  withUniformFailureTime,
} from "./uniform-failure.js";

function timing(elapsed: number) {
  let calls = 0;
  const start = new Date("2026-01-01T00:00:00Z");
  return {
    now: () => new Date(+start + (calls++ === 0 ? 0 : elapsed)),
    pause: vi.fn(() => Promise.resolve()),
  };
}

describe("uniform failure time of sign-ins", () => {
  it("pads a rejected sign-in to the minimum duration", async () => {
    const clock = timing(300);
    await expect(
      withUniformFailureTime(clock, () =>
        Promise.reject(UseCaseError.unauthorized()),
      ),
    ).rejects.toMatchObject({ code: "unauthorized" });
    expect(clock.pause).toHaveBeenCalledWith(failedSignInDuration - 300);
  });

  it("does not wait after a slow rejection, a success or other errors", async () => {
    const slow = timing(failedSignInDuration + 5);
    await expect(
      withUniformFailureTime(slow, () =>
        Promise.reject(UseCaseError.unauthorized()),
      ),
    ).rejects.toThrow();
    expect(slow.pause).toHaveBeenCalledWith(0);

    const success = timing(10);
    await expect(
      withUniformFailureTime(success, () => Promise.resolve("token")),
    ).resolves.toBe("token");
    const limited = timing(10);
    await expect(
      withUniformFailureTime(limited, () =>
        Promise.reject(new UseCaseError("rate_limited", "Zu viele")),
      ),
    ).rejects.toMatchObject({ code: "rate_limited" });
    expect(success.pause).not.toHaveBeenCalled();
    expect(limited.pause).not.toHaveBeenCalled();
  });
});
