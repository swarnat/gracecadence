import { configure } from "./features";
import { passwordMinimum } from "@gemeinde/contracts/accounts";
import { email } from "@gemeinde/contracts/scalars";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { isIP } from "node:net";
import { z } from "zod";

// eslint-disable-next-line no-restricted-syntax -- the one definition of the session cookie name
export const COOKIE = "gemeinde_session";

function isProxyAddress(value: string) {
  const [address = "", bits, ...extra] = value.split("/");
  const family = isIP(address);
  return (
    !!family &&
    !extra.length &&
    (bits === undefined ||
      (/^\d{1,3}$/.test(bits) &&
        Number(bits) > 0 &&
        Number(bits) <= (family === 4 ? 32 : 128)))
  );
}

export const passwordMinimumSetting = z.coerce
  .number()
  .pipe(passwordMinimum)
  .default(12);

const secretKey = z.string().regex(/^[a-f\d]{64}$/i);

const environmentShape = {
  PASSWORD_MIN_LENGTH: passwordMinimumSetting,
  DATABASE_URL: z.string().min(1),
  APP_SECRET: secretKey,
  /** The replaced secret while secret-rotation.ts moves stored data over. */
  APP_SECRET_PREVIOUS: z
    .union([z.literal(""), secretKey])
    .optional()
    .transform((value) => value || undefined),
  /** Signs hints on devices; without it the installation sends none. */
  PUSH_PRIVATE_KEY: z
    .union([z.literal(""), secretKey])
    .optional()
    .transform((value) => value || undefined),
  APP_URL: z.url().refine((value) => {
    const url = URL.parse(value);
    return (
      !!url &&
      !url.username &&
      !url.password &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
    );
  }, "Außerhalb von localhost muss APP_URL ein HTTPS-Origin sein."),
  /** Uploaded files that do not lie in the database. */
  FILES_DIR: z.string().trim().min(1).default("data/files"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  API_HOST: z.string().trim().min(1).default("127.0.0.1"),
  TRUST_PROXY: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    )
    .refine(
      (values) => values.every(isProxyAddress),
      "TRUST_PROXY erwartet IP-Adressen oder CIDR-Netze.",
    ),
  SMTP_HOST: z.string().default("127.0.0.1"),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(11025),
  SMTP_SECURE: z.enum(["true", "false"]).default("false"),
  SMTP_REQUIRE_TLS: z.enum(["true", "false"]).default("false"),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.email().default("gemeinde@example.test"),
  ENABLE_API_DOCS: z.enum(["true", "false"]).optional(),
  REQUIRE_SECOND_FACTOR: z.enum(["true", "false"]).optional(),
  NODE_ENV: z.string().optional(),
};

const environment = z.object(environmentShape).superRefine((env, ctx) => {
  if (
    URL.parse(env.APP_URL)?.protocol === "https:" &&
    /@(?:[^@]+\.)?example\.test$/i.test(env.MAIL_FROM)
  )
    ctx.addIssue({
      code: "custom",
      path: ["MAIL_FROM"],
      message: "Für HTTPS muss MAIL_FROM eine echte Absenderadresse sein.",
    });
});

@Injectable()
export class AppConfig {
  constructor(private readonly config: ConfigService) {}

  private parsed?: z.infer<typeof environment>;
  get secureCookies() {
    return new URL(this.env.APP_URL).protocol === "https:";
  }

  /** Swagger UI: on request, otherwise only for local development. */
  get apiDocsEnabled() {
    const { ENABLE_API_DOCS, NODE_ENV } = this.env;
    if (ENABLE_API_DOCS) return ENABLE_API_DOCS === "true";
    return !this.secureCookies && NODE_ENV !== "production";
  }

  /** Always in operation; a local installation can ask for it. */
  get enforcesSecondFactor() {
    return this.secureCookies || this.env.REQUIRE_SECOND_FACTOR === "true";
  }

  get sessionCookie() {
    return this.secureCookies ? "__Host-" + COOKIE : COOKIE;
  }

  get env() {
    return (this.parsed ??= environment.parse(
      Object.fromEntries(
        Object.keys(environment.shape).map((key) => [
          key,
          this.config.get(key),
        ]),
      ),
    ));
  }
}

/** Settings of the seed script: the first administrator account. */
const seedEnvironment = z.object({
  PASSWORD_MIN_LENGTH: environmentShape.PASSWORD_MIN_LENGTH,
  ADMIN_EMAIL: email,
  ADMIN_PASSWORD: z.string().optional(),
});

export function readSeedEnvironment(source: NodeJS.ProcessEnv = process.env) {
  return seedEnvironment.parse(source);
}

export const features = configure(process.env.GEMEINDE_FEATURES);
export function available<T>(
  key: keyof typeof features.modules,
  entries: T[],
): T[] {
  return features.modules[key] ? entries : [];
}
