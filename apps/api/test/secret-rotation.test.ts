import { randomBytes } from "node:crypto";
import { Secret, TOTP } from "otpauth";
import { expect, it } from "vitest";
import { ADMIN, PASSWORD, startEnvironment } from "./environment";
import { mailText } from "./mailbox";
import { apiFor } from "./support/api";
import { connectEnvironment } from "./support/environment";
import { tokenFrom } from "./support/http-client";
import { registrationBuilders } from "./support/registrations";

const generate = (secret: string) =>
  new TOTP({ secret: Secret.fromBase32(secret), period: 30 }).generate();
const newSecret = () => randomBytes(32).toString("hex");

it("stellt zweite Faktoren, wartende E-Mails und Links auf einen neuen Schlüssel um", async () => {
  const first = newSecret();
  const second = newSecret();
  const { stop, restart, ...info } = await startEnvironment(undefined, {
    APP_SECRET: first,
  });
  try {
    const env = connectEnvironment(info);
    const api = apiFor(env);
    const { office, client, login, person, invite } = api;
    const { secret } = await office.json<{ secret: string }>(
      "/api/auth/totp/setup",
      "POST",
      { password: PASSWORD },
    );
    const code = () => generate(secret);
    await office.json("/api/auth/totp/confirm", "POST", { code: code() });
    const signIn = async () => {
      // Each code works once; the test does not wait for the next one.
      await env.db.userAccount.updateMany({ data: { totpStep: null } });
      return login(ADMIN, PASSWORD, code());
    };

    const offer = await registrationBuilders(api).camp("Wechselfreizeit", 5);
    await office.json(`/api/offers/${offer.id}/publication`, "PATCH", {
      published: true,
    });
    const register = async (email: string) => {
      const sent = await client().call(
        `/api/public/offers/${offer.id}/registrations`,
        "POST",
        {
          id: crypto.randomUUID(),
          website: "",
          contact: { firstName: "Gisela", lastName: "Neu", email, phone: null },
          entries: [
            { person: null, birthDate: null, roleId: offer.guest, values: {} },
          ],
        },
      );
      expect(sent.status).toBe(200);
    };
    const token = async (email: string) =>
      tokenFrom(
        await mailText(
          env.mailUrl,
          email,
          "Anmeldung bestätigen: " + offer.name,
        ),
      );
    const preview = async (link: string) =>
      (
        await client().call("/api/registration-link/preview", "POST", {
          token: link,
        })
      ).status;

    await register("vorher@example.test");
    const oldLink = await token("vorher@example.test");
    expect(await preview(oldLink)).toBe(200);

    const starter = "einrichtung@example.test";
    await invite((await person("Einrichtung", starter)).id, starter);
    const starting = await login(starter);
    const setup = await starting.json<{ secret: string }>(
      "/api/auth/totp/setup",
      "POST",
      { password: PASSWORD },
    );
    await env.smtp.block(true);
    await register("wartend@example.test");

    // Without the old secret the data stays untouched and nothing starts.
    await expect(restart({ APP_SECRET: second })).rejects.toThrow(
      "APP_SECRET passt nicht",
    );

    await restart({ APP_SECRET: second, APP_SECRET_PREVIOUS: first });
    await env.smtp.block(false);
    // A setup in progress continues.
    await starting.json("/api/auth/totp/confirm", "POST", {
      code: generate(setup.secret),
    });
    expect(await preview(oldLink)).toBe(404);
    expect(await preview(await token("wartend@example.test"))).toBe(200);
    await signIn();

    await restart({ APP_SECRET: second });
    await signIn();
  } finally {
    await stop();
  }
});
