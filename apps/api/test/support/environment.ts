import { PrismaClient } from "@prisma/client";
import { afterAll, beforeEach, inject } from "vitest";
import type { EnvironmentInfo } from "../environment";

/** A running API with database access for one test file. */
export interface TestEnvironment extends EnvironmentInfo {
  db: PrismaClient;
  /** The last output of the API process. */
  logs(): Promise<string>;
  smtp: {
    /** Refuses (true) or relays (false) new SMTP connections of the API. */
    block(blocked: boolean): Promise<void>;
    /** Number of SMTP connections refused so far. */
    refused(): Promise<number>;
  };
}

async function smtpState(info: EnvironmentInfo, blocked?: boolean) {
  const response = await fetch(info.controlUrl + "/smtp", {
    method: blocked === undefined ? "GET" : "PUT",
    body: blocked === undefined ? undefined : JSON.stringify({ blocked }),
  });
  if (!response.ok) throw new Error("Teststeuerung: " + response.status);
  return (await response.json()) as { blocked: boolean; refused: number };
}

/** Connects a test file to a running environment and closes it afterwards. */
export function connectEnvironment(info: EnvironmentInfo): TestEnvironment {
  const db = new PrismaClient({
    datasources: { db: { url: info.databaseUrl } },
  });
  afterAll(() => db.$disconnect());
  return {
    ...info,
    db,
    logs: async () => (await fetch(info.controlUrl + "/logs")).text(),
    smtp: {
      block: async (blocked) => {
        await smtpState(info, blocked);
      },
      refused: async () => (await smtpState(info)).refused,
    },
  };
}

/**
 * The environment of the integration run (support/global-setup.ts). All
 * requests come from the same client IP, so each case starts with empty
 * rate limit buckets.
 */
export function sharedEnvironment() {
  const env = connectEnvironment(inject("environment"));
  beforeEach(async () => {
    await env.db.rateBucket.deleteMany();
  });
  return env;
}

declare module "vitest" {
  export interface ProvidedContext {
    environment: EnvironmentInfo;
  }
}
