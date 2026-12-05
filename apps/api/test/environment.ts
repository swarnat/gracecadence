import { randomBytes } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { createConnection, createServer, type Socket } from "node:net";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { PrismaClient } from "@prisma/client";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { GenericContainer, Wait } from "testcontainers";

const root = resolve(__dirname, "../../..");
const exec = promisify(execFile);
export const ADMIN = "buero@example.test";
export const PASSWORD = "Testpasswort-27!";
export const PASSWORD_MIN_LENGTH = 10;

async function freePort(): Promise<number> {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Kein lokaler Testport.");
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

export async function startEnvironment(
  prepareDatabase?: (url: string) => Promise<void>,
) {
  const cleanups: (() => Promise<unknown>)[] = [];
  async function stop() {
    for (const cleanup of cleanups.reverse())
      await cleanup().catch((error: unknown) => console.error(error));
  }
  try {
    const externalDatabase = process.env.GEMEINDE_TEST_DATABASE_URL;
    const externalMailbox = process.env.GEMEINDE_TEST_MAIL_URL;
    const externalSmtpPort = process.env.GEMEINDE_TEST_SMTP_PORT;
    let databaseUrl: string;
    let mailUrl: string;
    let smtpHost: string;
    let smtpPort: number;
    if (externalDatabase || externalMailbox || externalSmtpPort) {
      if (!externalDatabase || !externalMailbox || !externalSmtpPort)
        throw new Error(
          "Für lokale Tests PostgreSQL, Mailpit und SMTP gemeinsam angeben.",
        );
      databaseUrl = externalDatabase;
      mailUrl = externalMailbox;
      smtpHost = new URL(externalMailbox).hostname;
      smtpPort = Number(externalSmtpPort);
    } else {
      const postgres = await new PostgreSqlContainer("postgres:16").start();
      cleanups.push(() => postgres.stop());
      const mailpit = await new GenericContainer("axllent/mailpit:v1.27")
        .withExposedPorts(1025, 8025)
        .withWaitStrategy(Wait.forListeningPorts())
        .start();
      cleanups.push(() => mailpit.stop());
      databaseUrl = postgres.getConnectionUri();
      mailUrl =
        "http://" + mailpit.getHost() + ":" + mailpit.getMappedPort(8025);
      smtpHost = mailpit.getHost();
      smtpPort = mailpit.getMappedPort(1025);
    }
    const smtp = { blocked: false, refused: 0 };
    const sockets = new Set<Socket>();
    const smtpRelay = createServer((socket) => {
      if (smtp.blocked) {
        smtp.refused++;
        socket.destroy();
        return;
      }
      const upstream = createConnection({
        host: smtpHost,
        port: smtpPort,
      });
      for (const [connection, peer] of [
        [socket, upstream],
        [upstream, socket],
      ] as const) {
        sockets.add(connection);
        connection.on("error", () => peer.destroy());
        connection.on("close", () => {
          sockets.delete(connection);
          peer.destroy();
        });
      }
      socket.pipe(upstream).pipe(socket);
    });
    smtpRelay.listen(0, "127.0.0.1");
    await once(smtpRelay, "listening");
    cleanups.push(async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => smtpRelay.close(() => resolve()));
    });
    const relayAddress = smtpRelay.address();
    if (!relayAddress || typeof relayAddress === "string")
      throw new Error("Kein lokaler SMTP-Testport.");
    const port = await freePort();
    const url = "http://127.0.0.1:" + port;
    const env = {
      ...process.env,
      DATABASE_URL: databaseUrl,
      APP_SECRET: randomBytes(32).toString("hex"),
      APP_URL: url,
      API_PORT: String(port),
      API_HOST: "127.0.0.1",
      TRUST_PROXY: "",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(relayAddress.port),
      ADMIN_EMAIL: ADMIN,
      ADMIN_PASSWORD: PASSWORD,
      PASSWORD_MIN_LENGTH: String(PASSWORD_MIN_LENGTH),
      SMTP_SECURE: "false",
      SMTP_REQUIRE_TLS: "false",
      SMTP_USER: "",
    };
    await prepareDatabase?.(databaseUrl);
    await exec(
      process.execPath,
      ["node_modules/prisma/build/index.js", "migrate", "deploy"],
      { cwd: resolve(root, "apps/api"), env },
    );
    await exec(process.execPath, ["dist/seed.js"], {
      cwd: resolve(root, "apps/api"),
      env,
    });
    const app = spawn(process.execPath, ["dist/main.js"], {
      cwd: resolve(root, "apps/api"),
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    cleanups.push(async () => {
      if (app.exitCode !== null || app.signalCode !== null) return;
      const exit = once(app, "exit");
      app.kill("SIGTERM");
      const timedOut = await Promise.race([
        exit.then(() => false),
        delay(12000, true, { ref: false }),
      ]);
      if (timedOut) {
        app.kill("SIGKILL");
        await exit;
      }
    });
    let output = "";
    app.stdout.on("data", (data) => {
      output = (output + String(data)).slice(-16000);
    });
    app.stderr.on("data", (data) => {
      output = (output + String(data)).slice(-16000);
    });
    for (let attempt = 0; attempt < 150; attempt++) {
      if (app.exitCode !== null) break;
      if (
        await fetch(url + "/health")
          .then((response) => response.ok)
          .catch(() => false)
      ) {
        const db = new PrismaClient({
          datasources: { db: { url: databaseUrl } },
        });
        cleanups.push(() => db.$disconnect());
        return {
          url,
          mailUrl,
          db,
          databaseUrl,
          stop,
          smtp,
          logs: () => output,
        };
      }
      await delay(200);
    }
    throw new Error("Testanwendung konnte nicht gestartet werden.\n" + output);
  } catch (error) {
    await stop();
    throw error;
  }
}
