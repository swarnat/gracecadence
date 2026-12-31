import { setTimeout as pause } from "node:timers/promises";

export interface WaitOptions {
  /** Upper bound for the whole wait in milliseconds. */
  timeout?: number;
  /** Pause between two probes in milliseconds. */
  interval?: number;
}

/**
 * Probes until it returns a value other than undefined, null or false.
 *
 * This is the only place in the test support that pauses between probes.
 * Tests wait for a signal through this helper, vi.waitFor or expect.poll and
 * never for a fixed time (ESLint rule tests/no-fixed-delay). The helper stays
 * free of Vitest so the Playwright setup can use it as well.
 */
export async function waitFor<T>(
  probe: () =>
    Promise<T | undefined | null | false> | T | undefined | null | false,
  message: string,
  { timeout = 15000, interval = 150 }: WaitOptions = {},
): Promise<T> {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await probe();
    if (value !== undefined && value !== null && value !== false) return value;
    if (Date.now() >= deadline)
      throw new Error(message + " (nach " + timeout + " ms)");
    await pause(interval);
  }
}

const rateWindow = 15 * 60 * 1000;

/**
 * Rate limits count per window by the clock, and the shortest one the tests
 * reach is a quarter of an hour. Just before its end this waits for the next
 * one, so that all attempts of a case count together.
 */
export const steadyRateWindow = () =>
  waitFor(
    () => rateWindow - (Date.now() % rateWindow) > 30_000,
    "Das nächste Zeitfenster für Versuche beginnt nicht",
    { timeout: 35_000 },
  );
