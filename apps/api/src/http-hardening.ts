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

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
].join("; ");

/** One year, as browsers expect for HSTS preload lists. */
const hstsMaxAgeSeconds = 31_536_000;

/** Security headers for every response; API responses are never cached. */
export function securityHeaders(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  res.setHeader("Content-Security-Policy", contentSecurityPolicy);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  if (isApiPath(req.path)) res.setHeader("Cache-Control", "no-store");
  next();
}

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
