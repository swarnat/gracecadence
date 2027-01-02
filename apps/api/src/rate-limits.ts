import { days, hours, minutes } from "@gemeinde/foundation";
import type { Auth } from "./auth";
import { digest } from "./primitives";

type RateLimit = {
  /** Prefix of the bucket key; the client address follows it. */
  readonly bucket: string;
  readonly limit: number;
  readonly windowMs: number;
};

/** Attempts for opening and answering mailed links. */
const linkAttempts = { limit: 90, windowMs: minutes(15) } as const;
/** Registrations without an account per client and hour. */
const guestRequests = { limit: 30, windowMs: hours(1) } as const;
/** Mails that registrations send to one address per hour. */
const guestMails = { limit: 5, windowMs: hours(1) } as const;
/** Contact requests per client and hour. */
const contactRequests = { limit: 10, windowMs: hours(1) } as const;
/** Contact requests of everybody together per day. */
const allContactRequests = { limit: 200, windowMs: days(1) } as const;
/** Public files and pages per client and minute. */
const publicDownloads = { limit: 120, windowMs: minutes(1) } as const;

/** Named limits of the public, unauthenticated operations per client address. */
export const rateLimits = {
  publicFile: { bucket: "public-documents", ...publicDownloads },
  publicOffers: { bucket: "public-offers", ...publicDownloads },
  publicPages: { bucket: "public-pages", ...publicDownloads },
  screen: { bucket: "screen", ...publicDownloads },
  /** Apart from the pages, which stay reachable whatever they show. */
  publicImages: { bucket: "public-images", ...publicDownloads },
  calendarFeed: { bucket: "calendar-feed", ...publicDownloads },
  serviceLink: { bucket: "service-link", ...linkAttempts },
  guestLink: { bucket: "guest-link", ...linkAttempts },
  guestRequest: { bucket: "guest-request", ...guestRequests },
  /** Counts per mail address instead of the client address. */
  guestMail: { bucket: "guest-mail", ...guestMails },
  newsletterLink: { bucket: "newsletter-link", ...linkAttempts },
  newsletterRequest: { bucket: "newsletter-request", ...guestRequests },
  newsletterList: { bucket: "newsletter-list", ...publicDownloads },
  newsletterImage: { bucket: "newsletter-image", ...publicDownloads },
  contactForm: { bucket: "contact-form", ...publicDownloads },
  contactRequest: { bucket: "contact-request", ...contactRequests },
  /** Counts all clients together. */
  contactTotal: { bucket: "contact-total", ...allContactRequests },
  swapLink: { bucket: "service-swap-link", ...linkAttempts },
} as const satisfies Record<string, RateLimit>;

/**
 * Bucket of requests without a known client address. Behind a correctly
 * configured proxy every request has one; if not, these requests share one
 * limit, so a misconfiguration throttles them together instead of lifting
 * the limit.
 */
export const unknownClient = "unknown-client";

/** Who calls a public operation, as far as known. */
export type PublicContext = { ip?: string };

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

/** Counts a mail to somebody without an account against their address. */
export function limitMails(rateLimit: Auth["rateLimit"], email: string) {
  const { guestMail } = rateLimits;
  return rateLimit(
    rateLimitKey(guestMail, digest(email)),
    guestMail.limit,
    guestMail.windowMs,
  );
}

/** Ends a flood of contact requests that come from many clients. */
export function limitContactRequests(rateLimit: Auth["rateLimit"]) {
  const { contactTotal } = rateLimits;
  return rateLimit(
    contactTotal.bucket,
    contactTotal.limit,
    contactTotal.windowMs,
  );
}
