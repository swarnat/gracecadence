import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { existsSync } from "node:fs";
import { apiRoutePrefixes } from "./http-hardening";

const entry = "index.html";

/** Every path outside the API and the hashed assets. */
const spaRoute = new RegExp(
  "^(?!/(?:" + [...apiRoutePrefixes, "assets"].join("|") + ")(?:/|$)).*$",
  "i",
);

/**
 * Serves the built web app: static files and index.html for client routes.
 * index.html is sent relative to its root, because `send` rejects absolute
 * paths that pass through a dot directory such as `.claude`.
 */
export function serveSpa(server: Express, root: string) {
  if (!existsSync(root)) return false;
  server.use(express.static(root, { index: false }));
  server.get(spaRoute, (req: Request, res: Response, next: NextFunction) => {
    if (!req.accepts("html") || /\.[a-z0-9]+$/i.test(req.path)) {
      next();
      return;
    }
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(entry, { root });
  });
  return true;
}
