import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import cookieParser from "cookie-parser";
import express from "express";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { Database } from "./database";
import { activate } from "./infrastructure/plugins/store";
import { AppModule } from "./app";
import { AppConfig, COOKIE, features } from "./config";
import {
  embeddingHeaders,
  securityHeaders,
  strictTransportSecurity,
} from "./http-hardening";
import { allowedEmbedOrigins } from "./composition/administration";
import { applySecret } from "./composition/secret-rotation";
import { namedSchemas } from "./http";
import { serveSpa } from "./spa";

const bodyLimit = "1mb";

/** The API version, read from apps/api/package.json (src and dist alike). */
const apiVersion = z
  .object({ version: z.string() })
  .parse(
    JSON.parse(readFileSync(resolve(__dirname, "../package.json"), "utf8")),
  ).version;

export async function createApp(logger = true) {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest's documented factory accepts a plain options object.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: logger ? ["log", "warn", "error"] : false,
    bodyParser: false,
  });
  app.getHttpAdapter().getInstance().disable("x-powered-by");
  app.use(securityHeaders);
  app.use(express.json({ limit: bodyLimit }));
  app.use(cookieParser());
  return app;
}

export function describeApi(
  app: Awaited<ReturnType<typeof createApp>>,
  cookieName = COOKIE,
) {
  const options = new DocumentBuilder()
    .setTitle("Gemeindeplanung")
    .setDescription(
      "Personen, Gruppen, Kalender, Dienste, Lieder und Dokumente",
    )
    .setVersion(apiVersion)
    .addCookieAuth(cookieName, { type: "apiKey" }, COOKIE)
    .build();
  const document = SwaggerModule.createDocument(app, options);
  document.openapi = "3.1.0";
  document.components = {
    ...document.components,
    schemas: { ...document.components?.schemas, ...namedSchemas },
  };
  return document;
}

function configureProxy(app: NestExpressApplication, config: AppConfig) {
  const { TRUST_PROXY } = config.env;
  if (TRUST_PROXY.length)
    app.getHttpAdapter().getInstance().set("trust proxy", TRUST_PROXY);
  // The API does not terminate TLS itself, so HTTPS always means a proxy.
  if (config.secureCookies && !TRUST_PROXY.length)
    new Logger("Bootstrap").warn(
      "TRUST_PROXY ist leer. Alle Anfragen zählen damit als eine Adresse, und wenige Fehlversuche sperren die Anmeldung für alle. Trage die IP-Adressen oder Netze des Reverse-Proxys ein.",
    );
}

export async function start() {
  const app = await createApp();
  const config = app.get(AppConfig);
  configureProxy(app, config);
  await applySecret(app.get(Database), config.env);
  await activate(app.get(Database), features.plugins);
  if (config.secureCookies) app.use(strictTransportSecurity);
  if (config.apiDocsEnabled)
    SwaggerModule.setup(
      "api/docs",
      app,
      describeApi(app, config.sessionCookie),
    );
  app.use(embeddingHeaders(() => allowedEmbedOrigins(app.get(Database))));
  serveSpa(
    app.getHttpAdapter().getInstance(),
    resolve(__dirname, "../../web/dist"),
  );
  // Keep /health and /api on the same origin for cookie authentication.
  app.enableShutdownHooks();
  const { API_PORT, API_HOST } = config.env;
  await app.listen(API_PORT, API_HOST);
  return app;
}
