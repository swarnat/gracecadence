import { requireFixture } from "../../../tests/fixture";
import assert from "node:assert/strict";
import { Secret, TOTP } from "otpauth";
import { describe, expect, it } from "vitest";
import { PASSWORD, PASSWORD_MIN_LENGTH } from "./environment";
import { mailText, matchingMail } from "./mailbox";
import { digest } from "../src/primitives";
import { futureStart, futureEnd } from "./support/dates";
import { tokenFrom } from "./support/http-client";
import { apiTest } from "./support/api";
import { steadyRateWindow } from "./support/wait";

const { env, office, client, login, person, group, member, invite } = apiTest();

describe("Konten, Anmeldung und Kalenderfeeds", () => {
  it("verknüpft Einladungen mit der Person und sichert Anmeldung, 2FA, Wiederherstellung und Reset ab", async () => {
    const email = "auth-user@example.test";
    const user = await person("Anmeldung", email);
    const team = await group("Authteam");
    const second = await group("Zweites Authteam");
    for (const group of [team, second])
      await member(group.id, user.id, requireFixture(group.roles[0]).id);
    const invitationPath = "/api/people/" + user.id + "/invitation";
    const withoutInvitation = await office.call(invitationPath);
    expect(withoutInvitation.status).toBe(200);
    expect(withoutInvitation.headers.get("content-type")).toContain(
      "application/json",
    );
    expect(await withoutInvitation.json()).toBeNull();
    await office.add(invitationPath, {});
    expect(await office.json(invitationPath)).toMatchObject({ state: "OPEN" });
    const obsolete = tokenFrom(
      await mailText(env.mailUrl, email, "Einladung zur Gemeindeplanung"),
    );
    await office.add(invitationPath, {});
    expect(
      (
        await client().call("/api/auth/accept-invitation", "POST", {
          token: obsolete,
          password: PASSWORD,
        })
      ).status,
    ).toBe(400);
    await expect
      .poll(
        async () =>
          (
            await matchingMail(
              env.mailUrl,
              email,
              "Einladung zur Gemeindeplanung",
            )
          ).length,
      )
      .toBe(2);
    const token = tokenFrom(
      await mailText(env.mailUrl, email, "Einladung zur Gemeindeplanung"),
    );
    expect(token).not.toBe(obsolete);
    expect(await client().json("/api/auth/password-policy")).toEqual({
      minLength: PASSWORD_MIN_LENGTH,
    });
    const tooShort = await client().call(
      "/api/auth/accept-invitation",
      "POST",
      {
        token,
        password: PASSWORD.slice(0, PASSWORD_MIN_LENGTH - 1),
      },
    );
    expect(tooShort.status).toBe(400);
    expect(await tooShort.json()).toMatchObject({
      error: {
        message: expect.stringContaining(
          `mindestens ${PASSWORD_MIN_LENGTH} Zeichen`,
        ) as unknown,
      },
    });
    await client().add("/api/auth/accept-invitation", {
      token,
      password: PASSWORD,
    });
    expect(
      (
        await client().call("/api/auth/accept-invitation", "POST", {
          token,
          password: PASSWORD,
        })
      ).status,
    ).toBe(400);
    expect(
      await office.json("/api/people/" + user.id + "/invitation"),
    ).toMatchObject({ state: "ACCEPTED" });
    expect(
      await env.db.membership.count({
        where: { personId: user.id, archivedAt: null },
      }),
    ).toBe(2);

    const browser = client();
    const originalSignIn = await browser.call("/api/auth/login", "POST", {
      email,
      password: PASSWORD,
    });
    expect(originalSignIn.status).toBe(201);
    const [originalCookie] = requireFixture(
      originalSignIn.headers.get("set-cookie"),
    ).split(";", 1);
    assert(originalCookie);
    await browser.add("/api/auth/login", { email, password: PASSWORD });
    expect(
      (
        await client().call("/api/auth/me", "GET", undefined, {
          cookie: originalCookie,
        })
      ).status,
    ).toBe(401);
    const olderSession = await login(email);
    expect(await browser.json("/api/auth/me")).toMatchObject({
      personId: user.id,
      simulation: false,
    });
    const denied = await browser.call("/api/access/grants");
    expect(denied.status).toBe(403);
    expect(
      (
        await browser.call("/api/auth/totp/setup", "POST", {
          password: "Falsches Passwort",
        })
      ).status,
    ).toBe(401);
    const { secret } = await browser.json<{ secret: string }>(
      "/api/auth/totp/setup",
      "POST",
      { password: PASSWORD },
    );
    const otp = new TOTP({ secret: Secret.fromBase32(secret), period: 30 });
    expect(
      (
        await olderSession.call("/api/auth/totp/confirm", "POST", {
          code: otp.generate(),
        })
      ).status,
    ).toBe(400);
    const recovery = await browser.json<{ codes: string[] }>(
      "/api/auth/totp/confirm",
      "POST",
      { code: otp.generate() },
    );
    expect(recovery.codes).toHaveLength(10);
    expect((await olderSession.call("/api/auth/me")).status).toBe(401);
    expect((await browser.call("/api/auth/me")).status).toBe(200);
    expect(
      (
        await client().call("/api/auth/login", "POST", {
          email,
          password: PASSWORD,
        })
      ).status,
    ).toBe(401);
    const currentCode = otp.generate({ timestamp: Date.now() + 30_000 });
    await login(email, PASSWORD, currentCode);
    expect(
      (
        await client().call("/api/auth/login", "POST", {
          email,
          password: PASSWORD,
          code: currentCode,
        })
      ).status,
    ).toBe(401);
    const recovered = await login(email, PASSWORD, recovery.codes[0]);
    expect(
      (
        await client().call("/api/auth/login", "POST", {
          email,
          password: PASSWORD,
          code: recovery.codes[0],
        })
      ).status,
    ).toBe(401);
    expect((await recovered.call("/api/auth/logout", "POST")).status).toBe(201);
    expect((await recovered.call("/api/auth/me")).status).toBe(401);

    await client().add("/api/auth/reset-request", { email });
    const reset = tokenFrom(
      await mailText(env.mailUrl, email, "Passwort zurücksetzen"),
    );
    await client().add("/api/auth/reset-request", { email });
    await expect
      .poll(
        async () =>
          (await matchingMail(env.mailUrl, email, "Passwort zurücksetzen"))
            .length,
      )
      .toBe(2);
    const latestReset = tokenFrom(
      await mailText(env.mailUrl, email, "Passwort zurücksetzen"),
    );
    expect(latestReset).not.toBe(reset);
    const password = "Neues-Testpasswort-27!".slice(0, PASSWORD_MIN_LENGTH);
    const deniedReset = await client().call("/api/auth/reset", "POST", {
      token: reset,
      password: password.slice(1),
    });
    expect(deniedReset.status).toBe(400);
    expect(await deniedReset.json()).toMatchObject({
      error: {
        message: expect.stringContaining(
          `mindestens ${PASSWORD_MIN_LENGTH} Zeichen`,
        ) as unknown,
      },
    });
    const concurrentResets = await Promise.all([
      client().call("/api/auth/reset", "POST", { token: reset, password }),
      client().call("/api/auth/reset", "POST", { token: reset, password }),
    ]);
    expect(concurrentResets.map(({ status }) => status).sort()).toEqual([
      201, 400,
    ]);
    expect(
      (
        await client().call("/api/auth/reset", "POST", {
          token: latestReset,
          password,
        })
      ).status,
    ).toBe(400);
    expect((await browser.call("/api/auth/me")).status).toBe(401);
    expect(
      (
        await client().call("/api/auth/reset", "POST", {
          token: reset,
          password,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await client().call("/api/auth/login", "POST", {
          email,
          password: PASSWORD,
          code: recovery.codes[1],
        })
      ).status,
    ).toBe(401);
    const afterReset = await login(email, password, recovery.codes[1]);
    expect(await afterReset.json("/api/auth/me")).toMatchObject({
      totpEnabled: true,
    });
    const otherAfterReset = await login(email, password, recovery.codes[2]);
    await afterReset.add("/api/auth/totp/disable", {
      password,
      code: recovery.codes[3],
    });
    expect(await afterReset.json("/api/auth/me")).toMatchObject({
      totpEnabled: false,
    });
    expect((await otherAfterReset.call("/api/auth/me")).status).toBe(401);
    expect(
      await env.db.recoveryCode.count({
        where: { personId: user.id, usedAt: null },
      }),
    ).toBe(0);
    await login(email, password);
    await steadyRateWindow();
    const attempts = await Promise.all(
      Array.from({ length: 13 }, () =>
        client().call("/api/auth/login", "POST", {
          email: "unbekannt@example.test",
          password: PASSWORD,
        }),
      ),
    );
    expect(attempts.map(({ status }) => status).sort()).toEqual([
      ...Array<number>(12).fill(401),
      429,
    ]);
    const expired = "x".repeat(45);
    await env.db.accountToken.create({
      data: {
        personId: user.id,
        email,
        kind: "RESET",
        digest: digest(expired),
        expiresAt: new Date(0),
      },
    });
    expect(
      (
        await client().call("/api/auth/reset", "POST", {
          token: expired,
          password,
        })
      ).status,
    ).toBe(400);
  });

  it("meldet eine gesperrte Zwei-Faktor-Anmeldung wie eine fehlgeschlagene Anmeldung", async () => {
    const email = "faktorsperre@example.test";
    const user = await person("Faktorsperre", email);
    await invite(user.id, email);
    const browser = await login(email);
    const account = await env.db.userAccount.findUniqueOrThrow({
      where: { personId: user.id },
    });
    const { secret } = await browser.json<{ secret: string }>(
      "/api/auth/totp/setup",
      "POST",
      { password: PASSWORD },
    );
    const otp = new TOTP({ secret: Secret.fromBase32(secret), period: 30 });
    const { codes } = await browser.json<{ codes: string[] }>(
      "/api/auth/totp/confirm",
      "POST",
      { code: otp.generate() },
    );
    const windowMs = 15 * 60_000;
    const window = Math.floor(Date.now() / windowMs);
    await env.db.rateBucket.createMany({
      data: [window, window + 1].map((period) => ({
        id: digest(`login-factor:${account.id}:${period}`),
        count: 12,
        expiresAt: new Date((period + 1) * windowMs),
      })),
    });
    const code = requireFixture(codes[0]);
    const wrongPassword = await client().call("/api/auth/login", "POST", {
      email,
      password: "Falsches Passwort",
      code,
    });
    const blockedFactor = await client().call("/api/auth/login", "POST", {
      email,
      password: PASSWORD,
      code,
    });

    expect(wrongPassword.status).toBe(401);
    expect(blockedFactor.status).toBe(wrongPassword.status);
    expect(await blockedFactor.json()).toEqual(await wrongPassword.json());
    expect(blockedFactor.headers.has("set-cookie")).toBe(false);
  });

  it("liefert widerrufbare Kalenderfeeds mit stabiler UID und neuer SEQUENCE", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Kalenderabostandort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Abo-Eventgruppe",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Abo-Raum",
      campusId: campus.id,
      room: "Saal",
    });
    const schedule = {
      title: "Abo, Prüfung; Umlaut ä",
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    };
    const event = await office.add("/api/events", {
      ...schedule,
      eventGroupId: eventGroup.id,
    });
    expect(
      (
        await client().call("/api/calendar/feeds", "POST", {
          eventGroupId: eventGroup.id,
        })
      ).status,
    ).toBe(401);
    const issued = await office.add<{ id: string; url: string }>(
      "/api/calendar/feeds",
      { eventGroupId: eventGroup.id },
    );
    const url = new URL(issued.url);
    expect(url.search).toBe("");
    expect(url.pathname).toMatch(/^\/api\/calendar\/feeds\/[\w-]{43}\.ics$/);
    const first = await client().call(url.pathname);
    expect(first.headers.get("content-type")).toMatch(/text\/calendar/);
    const before = await first.text();
    expect(before).toContain("SUMMARY:Abo\\, Prüfung\\; Umlaut ä");
    expect(before).toContain("SEQUENCE:0");
    expect(
      await (
        await office.call("/api/events/" + event.id + "/calendar.ics")
      ).text(),
    ).toContain(requireFixture(before.match(/UID:[^\r]+/))[0]);
    await office.json("/api/events/" + event.id, "PATCH", {
      ...schedule,
      title: "Abo verschoben",
      startsAt: new Date(+new Date(futureStart) + 3600000).toISOString(),
      endsAt: new Date(+new Date(futureEnd) + 3600000).toISOString(),
    });
    const after = await (await client().call(url.pathname)).text();
    expect(after).toContain(requireFixture(before.match(/UID:[^\r]+/))[0]);
    expect(after).toContain("SEQUENCE:1");
    expect(after).toContain("SUMMARY:Abo verschoben");
    await office.json("/api/calendar/feeds/" + issued.id, "DELETE");
    expect((await client().call(url.pathname)).status).toBe(404);
  });
});
