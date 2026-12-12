import { ConfigService } from "@nestjs/config";
import { describe, expect, it } from "vitest";
import {
  AppConfig,
  passwordMinimumSetting,
  readSeedEnvironment,
} from "./config";

function config(
  APP_URL: string,
  TRUST_PROXY = "",
  MAIL_FROM = "buero@example.org",
) {
  return new AppConfig(
    new ConfigService({
      APP_URL,
      TRUST_PROXY,
      MAIL_FROM,
      APP_SECRET: "b".repeat(64),
      DATABASE_URL: "postgresql://localhost/test",
    }),
  );
}

describe("Sichere Verbindungseinstellungen", () => {
  it("verwendet unter HTTPS einen hostgebundenen Sitzungs-Cookie", () => {
    const app = config("https://gemeinde.example.test");
    expect(app.secureCookies).toBe(true);
    expect(app.sessionCookie).toBe("__Host-gemeinde_session");
  });

  it("erlaubt HTTP für lokale Browser und verlangt sonst HTTPS", () => {
    expect(config("http://localhost:5173").sessionCookie).toBe(
      "gemeinde_session",
    );
    expect(() => config("http://gemeinde.example.test").env).toThrow();
    expect(() => config("https://gemeinde.example.test/ordner").env).toThrow();
  });

  it("verlangt eine gültige Absenderadresse für HTTPS", () => {
    expect(
      () =>
        config("https://gemeinde.example.test", "", "gemeinde@example.test")
          .env,
    ).toThrow(/MAIL_FROM/);
    expect(
      () => config("https://gemeinde.example.test", "", "keine-adresse").env,
    ).toThrow(/MAIL_FROM/);
  });

  it("akzeptiert nur ausdrücklich angegebene Proxy-Adressen und Netze", () => {
    expect(
      config("https://gemeinde.example.test", "127.0.0.1, 192.0.2.0/24").env
        .TRUST_PROXY,
    ).toEqual(["127.0.0.1", "192.0.2.0/24"]);
    expect(() => config("https://gemeinde.example.test", "true").env).toThrow();
    expect(
      () => config("https://gemeinde.example.test", "0.0.0.0/0").env,
    ).toThrow();
  });
});

describe("Passwort-Mindestlänge", () => {
  it("verwendet standardmäßig zwölf Zeichen und liest einen anderen Wert aus der Umgebung", () => {
    expect(passwordMinimumSetting.parse(undefined)).toBe(12);
    expect(passwordMinimumSetting.parse("10")).toBe(10);
  });

  it.each(["0", "7", "129", "12.5", "ungültig"])(
    "weist die ungültige Einstellung %s ab",
    (value) => {
      expect(passwordMinimumSetting.safeParse(value).success).toBe(false);
    },
  );
});

describe("Weitere Einstellungen", () => {
  function withEnv(values: Record<string, string>) {
    return new AppConfig(
      new ConfigService({
        APP_URL: "http://localhost:5173",
        APP_SECRET: "b".repeat(64),
        DATABASE_URL: "postgresql://localhost/test",
        ...values,
      }),
    );
  }

  it("zeigt die API-Dokumentation nur lokal oder auf Wunsch", () => {
    expect(withEnv({}).apiDocsEnabled).toBe(true);
    expect(withEnv({ NODE_ENV: "production" }).apiDocsEnabled).toBe(false);
    expect(
      withEnv({ NODE_ENV: "production", ENABLE_API_DOCS: "true" })
        .apiDocsEnabled,
    ).toBe(true);
    expect(withEnv({ ENABLE_API_DOCS: "false" }).apiDocsEnabled).toBe(false);
  });

  it("prüft die Startdaten mit dem Schema der Umgebung", () => {
    expect(
      readSeedEnvironment({
        ADMIN_EMAIL: "buero@example.org",
        ADMIN_PASSWORD: "x",
        PASSWORD_MIN_LENGTH: "14",
      }),
    ).toEqual({
      ADMIN_EMAIL: "buero@example.org",
      ADMIN_PASSWORD: "x",
      PASSWORD_MIN_LENGTH: 14,
    });
    expect(readSeedEnvironment({ ADMIN_EMAIL: "a@example.org" })).toMatchObject(
      { PASSWORD_MIN_LENGTH: 12 },
    );
    expect(() =>
      readSeedEnvironment({
        ADMIN_EMAIL: "a@example.org",
        PASSWORD_MIN_LENGTH: "3",
      }),
    ).toThrow();
    expect(() => readSeedEnvironment({})).toThrow();
  });
});
