import { Secret, TOTP } from "otpauth";
import { expect, it } from "vitest";
import { ADMIN, PASSWORD, startEnvironment } from "./environment";
import { connectEnvironment } from "./support/environment";
import { login } from "./support/http-client";

const generator = (secret: string) =>
  new TOTP({ secret: Secret.fromBase32(secret), period: 30 });

it("verlangt den zweiten Faktor vor der Arbeit mit der Rechteverwaltung", async () => {
  const { stop, ...info } = await startEnvironment(undefined, {
    REQUIRE_SECOND_FACTOR: "true",
  });
  try {
    const env = connectEnvironment(info);
    const office = await login(env, ADMIN);
    const status = async (path: string, method?: string, body?: unknown) =>
      (await office.call(path, method, body)).status;
    const missing = async () =>
      (await office.json<{ secondFactorMissing: boolean }>("/api/auth/me"))
        .secondFactorMissing;

    expect(await missing()).toBe(true);
    for (const path of ["/api/people", "/api/access/grants", "/api/directory"])
      expect(await status(path), path).toBe(403);
    const campus = { name: "Nord" };
    const campuses = "/api/admin/directory/campuses";
    expect(await status(campuses, "POST", campus)).toBe(403);
    expect(await status("/api/features")).toBe(200);

    const { secret } = await office.json<{ secret: string }>(
      "/api/auth/totp/setup",
      "POST",
      { password: PASSWORD },
    );
    const { codes } = await office.json<{ codes: string[] }>(
      "/api/auth/totp/confirm",
      "POST",
      { code: generator(secret).generate() },
    );
    expect(await missing()).toBe(false);
    expect(await status("/api/people")).toBe(200);
    expect(await status(campuses, "POST", campus)).toBe(201);

    // Changing the device is possible, but the new one is due at once.
    expect(
      await status("/api/auth/totp/disable", "POST", {
        password: PASSWORD,
        code: codes[0],
      }),
    ).toBe(201);
    expect(await missing()).toBe(true);
    expect(await status("/api/people")).toBe(403);
    expect(await status("/api/auth/logout", "POST")).toBe(201);
  } finally {
    await stop();
  }
});
