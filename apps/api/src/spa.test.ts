import express from "express";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isApiPath, securityHeaders } from "./http-hardening";
import { serveSpa } from "./spa";

describe("serveSpa", () => {
  let base = "";
  let directory = "";
  let close = () => Promise.resolve();

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), "spa-"));
    // A checkout below a dot directory such as .claude/worktrees.
    const root = join(directory, ".hidden", "web", "dist");
    await mkdir(join(root, "assets"), { recursive: true });
    await writeFile(join(root, "index.html"), "<!doctype html><p>App</p>");
    await writeFile(join(root, "assets", "app.js"), "console.log(1);");
    const app = express();
    app.use(securityHeaders);
    expect(serveSpa(app, root)).toBe(true);
    app.get("/api/ping", (_req, res) => {
      res.json({ ok: true });
    });
    const server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    base = "http://127.0.0.1:" + String((server.address() as AddressInfo).port);
    close = () =>
      new Promise((resolve) => {
        server.close(() => {
          resolve();
        });
      });
  });

  afterAll(async () => {
    await close();
    await rm(directory, { recursive: true, force: true });
  });

  it("serves index.html for client routes below a dot directory", async () => {
    const page = await fetch(base + "/kalender/woche", {
      headers: { accept: "text/html" },
    });
    expect(page.status).toBe(200);
    expect(page.headers.get("cache-control")).toBe("no-cache");
    expect(await page.text()).toContain("App");
  });

  it("serves assets and leaves API routes to the API", async () => {
    expect((await fetch(base + "/assets/app.js")).status).toBe(200);
    const api = await fetch(base + "/api/ping", {
      headers: { accept: "text/html" },
    });
    expect(await api.json()).toEqual({ ok: true });
    expect(api.headers.get("cache-control")).toBe("no-store");
    expect(api.headers.get("x-frame-options")).toBe("DENY");
  });

  it("returns false without a built web app", () => {
    expect(serveSpa(express(), join(directory, "missing"))).toBe(false);
  });
});

describe("isApiPath", () => {
  it("matches /api and /health with and without trailing segments", () => {
    for (const path of ["/api", "/api/people", "/health", "/health/", "/API/x"])
      expect(isApiPath(path)).toBe(true);
    for (const path of ["/apis", "/healthy", "/", "/kalender"])
      expect(isApiPath(path)).toBe(false);
  });
});
