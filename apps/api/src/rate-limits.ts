import { minutes } from "@gemeinde/foundation";
import type { Auth } from "./auth";

type RateLimit = {
  /** Prefix of the bucket key; the client address follows it. */
  readonly bucket: string;
  readonly limit: number;
  readonly windowMs: number;
};

/** Attempts for previewing and answering mailed service and swap links. */
const linkAttempts = { limit: 90, windowMs: minutes(15) } as const;
/** Public files and pages per client and minute. */
const publicDownloads = { limit: 120, windowMs: minutes(1) } as const;

/** Named limits of the public, unauthenticated operations per client address. */
export const rateLimits = {
  publicFile: { bucket: "public-documents", ...publicDownloads },
  publicOffers: { bucket: "public-offers", ...publicDownloads },
  calendarFeed: { bucket: "calendar-feed", ...publicDownloads },
  serviceLink: { bucket: "service-link", ...linkAttempts },
  swapLink: { bucket: "service-swap-link", ...linkAttempts },
} as const satisfies Record<string, RateLimit>;

/**
 * Bucket of requests without a known client address. Behind a correctly
 * configured proxy every request has one; if not, these requests share one
 * limit, so a misconfiguration throttles them together instead of lifting
 * the limit.
 */
export const unknownClient = "unknown-client";

/** The rate-limit bucket of a client address for the given limit. */
export function rateLimitKey(profile: RateLimit, ip: string | undefined) {
  return profile.bucket + ":" + (ip || unknownClient);
}

/**
 * Wraps a public operation so that each call first counts against the
 * client's bucket of the given limit.
 */
export function limited<Context extends { ip?: string }, Command, Result>(
  rateLimit: Auth["rateLimit"],
  profile: RateLimit,
  handler: (context: Context, command: Command) => Promise<Result>,
) {
  return async (context: Context, command: Command) => {
    await rateLimit(
      rateLimitKey(profile, context.ip),
      profile.limit,
      profile.windowMs,
    );
    return handler(context, command);
  };
}
