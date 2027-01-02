import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { apiTest } from "./support/api";

const { office, client } = apiTest();

describe("HTTP-Grundlagen", () => {
  it("liefert Health mit Sicherheitsheadern", async () => {
    expect(await client().json("/health")).toEqual({ status: "ok" });
    const health = await client().call("/health");
    expect(health.headers.has("x-powered-by")).toBe(false);
    expect(health.headers.get("x-content-type-options")).toBe("nosniff");
    expect(health.headers.get("content-security-policy")).toContain(
      "frame-ancestors 'none'",
    );
  });

  it("lehnt eine fehlerhafte Session ab und löscht beim Abmelden das Cookie", async () => {
    const malformedSession = await client().call(
      "/API/AUTH/ME",
      "GET",
      undefined,
      {
        cookie:
          "gemeinde_session=" + encodeURIComponent('j:{"shape":"object"}'),
        accept: "text/html",
      },
    );
    expect(malformedSession.status).toBe(401);
    const logout = await client().call("/api/auth/logout", "POST", undefined, {
      cookie: "gemeinde_session=abgelaufen",
    });
    expect(logout.status).toBe(201);
    expect(logout.headers.get("set-cookie")).toContain("gemeinde_session=;");
    expect(malformedSession.headers.get("cache-control")).toBe("no-store");
  });

  it("dokumentiert alle Routen in Swagger und verlangt außerhalb der öffentlichen eine Session", async () => {
    const auth = client();
    const document = await auth.json<{
      paths: Record<string, Record<string, { summary?: string }>>;
    }>("/api/docs-json");
    expect(Object.keys(document.paths).length).toBeGreaterThan(40);
    const publicRoutes = new Set([
      "/health",
      "/api/auth/login",
      "/api/auth/logout",
      "/api/auth/password-policy",
      "/api/auth/reset-request",
      "/api/auth/reset",
      "/api/auth/accept-invitation",
      "/api/service-link/preview",
      "/api/service-link/answer",
      "/api/service-swap-link/preview",
      "/api/service-swap-link/respond",
      "/api/calendar/feeds/{token}.ics",
      "/api/public/documents/{id}/{file}",
      "/api/public/document-series/{slug}/latest/{file}",
      "/api/public/contact",
      "/api/public/newsletters",
      "/api/public/newsletters/subscriptions",
      "/api/public/newsletters/unsubscribe",
      "/api/public/newsletter-images/{id}/{imageId}",
      "/api/newsletter-link/preview",
      "/api/newsletter-link/confirm",
      "/api/newsletter-link/end",
      "/api/public/frame",
      "/api/public/screens/view",
      "/api/public/screens/image",
      "/api/public/groups",
      "/api/public/groups/{id}",
      "/api/public/images/{id}",
      "/api/public/events",
      "/api/public/events/calendar.ics",
      "/api/public/events/campuses",
      "/api/public/events/{id}",
      "/api/public/events/{id}/calendar.ics",
      "/api/public/offers",
      "/api/public/offers/{id}",
      "/api/public/offers/{id}/registrations",
      "/api/registration-link/preview",
      "/api/registration-link/confirm",
      "/api/registration-link/cancel",
    ]);
    for (const [path, methods] of Object.entries(document.paths)) {
      if (publicRoutes.has(path)) continue;
      for (const [method, operation] of Object.entries(methods)) {
        expect(operation.summary).toBeTruthy();
        const url = path.replace(/\{[^}]+\}/g, randomUUID());
        const response = await auth.call(
          url,
          method.toUpperCase(),
          method === "get" ? undefined : {},
        );
        expect(response.status, method + " " + path).toBe(401);
      }
    }
  });

  it("meldet Eingabefehler einheitlich und lehnt fremde Origins ab", async () => {
    const invalid = await office.call("/api/people", "POST", {
      firstName: "",
      lastName: "",
    });
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({
      error: {
        status: 400,
        details: [{ path: "firstName" }, { path: "lastName" }],
      },
    });
    const csrf = await office.call(
      "/api/people",
      "POST",
      { firstName: "A", lastName: "B" },
      { origin: "https://unrelated.example.test" },
    );
    expect(csrf.status).toBe(403);
  });
});
