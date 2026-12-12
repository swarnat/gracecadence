import { second, UseCaseError } from "@gemeinde/foundation";

/** Minimum duration of every rejected sign-in. */
export const failedSignInDuration = second;

type FailureTiming = {
  now(): Date;
  pause(ms: number): Promise<void>;
};

/**
 * Runs a sign-in and lets every `unauthorized` rejection take at least
 * `failedSignInDuration`, so the response time does not reveal a correct
 * password of an account with a second factor.
 */
export async function withUniformFailureTime<T>(
  timing: FailureTiming,
  run: () => Promise<T>,
): Promise<T> {
  const started = +timing.now();
  try {
    return await run();
  } catch (error) {
    if (error instanceof UseCaseError && error.code === "unauthorized")
      await timing.pause(
        Math.max(0, failedSignInDuration - (+timing.now() - started)),
      );
    throw error;
  }
}
