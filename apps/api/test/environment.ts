import { randomBytes } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { createServer as createHttpServer } from "node:http";
import { createConnection, createServer, type Socket } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { GenericContainer, Wait } from "testcontainers";
import { waitFor } from "./support/wait";

const root = resolve(__dirname, "../../..");
const exec = promisify(execFile);
export const ADMIN = "buero@example.test";
export const PASSWORD = "Testpasswort-27!";
export const PASSWORD_MIN_LENGTH = 10;

/**
 * Addresses of a running test environment. The values are serialisable, so a
 * Vitest global setup can hand them to every test file (see support/).
 */
export interface EnvironmentInfo {
  url: string;
  mailUrl: string;
  databaseUrl: string;
  /** Where the app keeps uploaded files. */
  filesDirectory: string;
  /** Serves GET /logs and GET/PUT /smtp for the SMTP relay of the app. */
  controlUrl: string;
}

async function listen(server: ReturnType<typeof createServer>) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Kein lokaler Testport.");
  return address.port;
}

async function close(server: ReturnType<typeof createServer>) {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

async function freePort(): Promise<number> {
  const server = createServer();
  const port = await listen(server);
  await close(server);
  return port;
}

/** Lets test workers read the app log and block the SMTP relay. */
async function controlServer(
  smtp: { blocked: boolean; refused: number },
  logs: () => string,
) {
  const server = createHttpServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://control").pathname;
    if (path === "/logs") {
      response.end(logs());
      return;
    }
    if (path !== "/smtp") {
      response.writeHead(404).end();
      return;
    }
    if (request.method === "PUT") {
      let body = "";
      request.on("data", (chunk) => (body += String(chunk)));
      request.on("end", () => {
        smtp.blocked = (JSON.parse(body) as { blocked: boolean }).blocked;
        response.end(JSON.stringify(smtp));
      });
      return;
    }
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify(smtp));
  });
  return { server, port: await listen(server) };
}

/** Starts the built API and waits until it answers. */
async function launchApp(
  env: NodeJS.ProcessEnv & { APP_URL: string },
  log: (data: string) => void,
) {
  let output = "";
  const app = spawn(process.execPath, ["dist/main.js"], {
    cwd: resolve(root, "apps/api"),
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (const stream of [app.stdout, app.stderr])
    stream.on("data", (data) => {
      output = (output + String(data)).slice(-16000);
      log(String(data));
    });
  const exited = () => app.exitCode !== null || app.signalCode !== null;
  async function stop() {
    if (exited()) return;
    app.kill("SIGTERM");
    try {
      await waitFor(exited, "Testanwendung beendet sich nicht", {
        timeout: 12000,
      });
    } catch {
      const exit = once(app, "exit");
      app.kill("SIGKILL");
      await exit;
    }
  }
  const healthy = () =>
    fetch(env.APP_URL + "/health")
      .then((response) => response.ok)
      .catch(() => false);
  const state = await waitFor(
    async () => (exited() ? "exited" : (await healthy()) && "ready"),
    "Testanwendung antwortet nicht",
    { timeout: 30000, interval: 200 },
  ).catch(() => "timeout");
  if (state !== "ready") {
    await stop();
    throw new Error("Testanwendung konnte nicht gestartet werden.\n" + output);
  }
  return { stop };
}

export async function startEnvironment(
  prepareDatabase?: (url: string) => Promise<void>,
  settings: Readonly<Record<string, string>> = {},
): Promise<
  EnvironmentInfo & {
    /** Starts the app again with other settings on the same database. */
    restart: (changes: Readonly<Record<string, string>>) => Promise<void>;
    stop: () => Promise<void>;
  }
> {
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
      const target = new URL(externalDatabase);
      // Upgrade fixtures must start before the current migrations are applied.
      if (prepareDatabase) target.pathname += "_upgrade";
      databaseUrl = target.href;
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
    const relayPort = await listen(smtpRelay);
    cleanups.push(async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => smtpRelay.close(() => resolve()));
    });
    let output = "";
    const log = (data: string) => {
      output = (output + data).slice(-16000);
    };
    const control = await controlServer(smtp, () => output);
    cleanups.push(() => close(control.server));
    const port = await freePort();
    const url = "http://127.0.0.1:" + port;
    const filesDirectory = await mkdtemp(join(tmpdir(), "gemeinde-files-"));
    cleanups.push(() => rm(filesDirectory, { recursive: true, force: true }));
    const env = {
      ...process.env,
      FILES_DIR: filesDirectory,
      DATABASE_URL: databaseUrl,
      APP_SECRET: randomBytes(32).toString("hex"),
      PUSH_PRIVATE_KEY: randomBytes(32).toString("hex"),
      APP_URL: url,
      API_PORT: String(port),
      API_HOST: "127.0.0.1",
      TRUST_PROXY: "",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(relayPort),
      ADMIN_EMAIL: ADMIN,
      ADMIN_PASSWORD: PASSWORD,
      PASSWORD_MIN_LENGTH: String(PASSWORD_MIN_LENGTH),
      SMTP_SECURE: "false",
      SMTP_REQUIRE_TLS: "false",
      SMTP_USER: "",
      REQUIRE_SECOND_FACTOR: "false",
      ...settings,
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
    let app = await launchApp(env, log);
    cleanups.push(() => app.stop());
    return {
      url,
      mailUrl,
      databaseUrl,
      filesDirectory,
      controlUrl: "http://127.0.0.1:" + control.port,
      restart: async (changes) => {
        await app.stop();
        output = "";
        app = await launchApp({ ...env, ...changes }, log);
      },
      stop,
    };
  } catch (error) {
    await stop();
    throw error;
  }
}
