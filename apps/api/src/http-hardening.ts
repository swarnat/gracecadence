import type { NextFunction, Request, Response } from "express";

/** Path prefixes the API serves itself; everything else belongs to the SPA. */
export const apiRoutePrefixes = ["api", "health"] as const;

const apiRoute = new RegExp(
  "^/(?:" + apiRoutePrefixes.join("|") + ")(?:/|$)",
  "i",
);

/** Whether the request path belongs to the API (`/api/...`, `/health`). */
export function isApiPath(path: string) {
  return apiRoute.test(path);
}

const contentSecurityPolicy = (frameAncestors: string) =>
  [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors " + frameAncestors,
    "form-action 'self'",
    // The foyer screen keeps its images as blobs for times without a network.
    "img-src 'self' data: blob:",
    "style-src 'self' 'unsafe-inline'",
  ].join("; ");
const noFrames = contentSecurityPolicy("'none'");
const policyHeader = "Content-Security-Policy";

/** The only pages that other websites may show; neither has a sign-in. */
const embeddedPage = /^\/einbetten\/(?:termine|angebote)\/?$/;

/** One year, as browsers expect for HSTS preload lists. */
const hstsMaxAgeSeconds = 31_536_000;

/** Security headers for every response; API responses are never cached. */
export function securityHeaders(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  res.setHeader(policyHeader, noFrames);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  if (isApiPath(req.path)) res.setHeader("Cache-Control", "no-store");
  next();
}

/**
 * Opens the embedded pages for the listed websites. Every other path, and
 * these pages without a list, keep the headers that forbid frames.
 */
export const embeddingHeaders =
  (origins: () => Promise<string[]>) =>
  async (req: Request, res: Response, next: NextFunction) => {
    if (embeddedPage.test(req.path)) {
      const allowed = await origins().catch(() => []);
      if (allowed.length) {
        res.setHeader(policyHeader, contentSecurityPolicy(allowed.join(" ")));
        res.removeHeader("X-Frame-Options");
      }
    }
    next();
  };

/** HSTS for deployments behind HTTPS. */
export function strictTransportSecurity(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  res.setHeader(
    "Strict-Transport-Security",
    "max-age=" + String(hstsMaxAgeSeconds),
  );
  next();
}
