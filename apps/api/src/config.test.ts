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

describe("secure connection settings", () => {
  it("uses a host-bound session cookie under HTTPS", () => {
    const app = config("https://gemeinde.example.test");
    expect(app.secureCookies).toBe(true);
    expect(app.sessionCookie).toBe("__Host-gemeinde_session");
  });

  it("enforces the second factor in operation and locally on request", () => {
    expect(config("https://gemeinde.example.test").enforcesSecondFactor).toBe(
      true,
    );
    expect(config("http://localhost:5173").enforcesSecondFactor).toBe(false);
  });

  it("allows HTTP for local browsers and requires HTTPS otherwise", () => {
    expect(config("http://localhost:5173").sessionCookie).toBe(
      "gemeinde_session",
    );
    expect(() => config("http://gemeinde.example.test").env).toThrow();
    expect(() => config("https://gemeinde.example.test/ordner").env).toThrow();
  });

  it("requires a valid sender address for HTTPS", () => {
    expect(
      () =>
        config("https://gemeinde.example.test", "", "gemeinde@example.test")
          .env,
    ).toThrow(/MAIL_FROM/);
    expect(
      () => config("https://gemeinde.example.test", "", "keine-adresse").env,
    ).toThrow(/MAIL_FROM/);
  });

  it("accepts only explicitly configured proxy addresses and networks", () => {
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

describe("password minimum length", () => {
  it("defaults to twelve characters and reads another value from the environment", () => {
    expect(passwordMinimumSetting.parse(undefined)).toBe(12);
    expect(passwordMinimumSetting.parse("10")).toBe(10);
  });

  it.each(["0", "7", "129", "12.5", "ungültig"])(
    "rejects the invalid setting %s",
    (value) => {
      expect(passwordMinimumSetting.safeParse(value).success).toBe(false);
    },
  );
});

describe("other settings", () => {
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

  it("exposes the API documentation only locally or when enabled", () => {
    expect(withEnv({}).apiDocsEnabled).toBe(true);
    expect(withEnv({ NODE_ENV: "production" }).apiDocsEnabled).toBe(false);
    expect(
      withEnv({ NODE_ENV: "production", ENABLE_API_DOCS: "true" })
        .apiDocsEnabled,
    ).toBe(true);
    expect(withEnv({ ENABLE_API_DOCS: "false" }).apiDocsEnabled).toBe(false);
  });

  it("treats an empty previous secret as none", () => {
    const previous = (value: string) =>
      withEnv({ APP_SECRET_PREVIOUS: value }).env.APP_SECRET_PREVIOUS;
    expect(previous("")).toBeUndefined();
    expect(previous("c".repeat(64))).toBe("c".repeat(64));
    expect(() => previous("zu kurz")).toThrow();
  });

  it("validates the seed data with the environment schema", () => {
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
