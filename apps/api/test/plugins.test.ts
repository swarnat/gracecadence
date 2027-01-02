import { PrismaClient } from "@prisma/client";
import { it, expect, vi } from "vitest";
import { Database } from "../src/database";
import { activate } from "../src/infrastructure/plugins/store";
import type { Plugin } from "../src/plugin-api";
import { apiTest } from "./support/api";
import { startEnvironment, ADMIN } from "./environment";
import { login } from "./support/http-client";
const { env } = apiTest();
it("migriert gemeinsam, serialisiert parallele Starts und verhindert Rückstufungen", async () => {
  vi.stubEnv("DATABASE_URL", env.databaseUrl);
  const db = new Database();
  const plugin: Plugin = {
    id: "counter",
    version: "1.0.0",
    api: 1,
    modules: [],
    requires: {},
    operations: [],
    history: [{ fields: { count: "integer" }, upgrade: () => ({ count: 1 }) }],
  };
  const next: Plugin = {
    ...plugin,
    history: [
      ...plugin.history,
      {
        fields: { count: "integer" },
        upgrade: (state) => ({ count: Number(state.count) + 1 }),
      },
    ],
  };
  const current = () =>
    env.db.pluginState.findUnique({ where: { id: plugin.id } });
  try {
    await Promise.all([activate(db, [plugin]), activate(db, [plugin])]);
    await expect(
      activate(db, [
        next,
        {
          ...plugin,
          id: "broken",
          history: [
            {
              fields: { count: "integer" },
              upgrade: () => ({ count: "invalid" }),
            },
          ],
        },
      ]),
    ).rejects.toThrow();
    expect(await current()).toMatchObject({ revision: 1, data: { count: 1 } });
    await Promise.all([activate(db, [next]), activate(db, [next])]);
    await activate(db, []);
    await activate(db, [next]);
    expect(await current()).toMatchObject({ revision: 2, data: { count: 2 } });
    await expect(activate(db, [plugin])).rejects.toThrow();
    await expect(
      activate(db, [
        {
          ...next,
          history: [
            ...plugin.history,
            { fields: { other: "integer" }, upgrade: () => ({ other: 0 }) },
          ],
        },
      ]),
    ).rejects.toThrow();
  } finally {
    await db.onApplicationShutdown();
    vi.unstubAllEnvs();
  }
});
it("sperrt Module und führt nur autorisierte Plugin-Aktionen aus", async () => {
  vi.stubEnv(
    "GEMEINDE_FEATURES",
    JSON.stringify({
      modules: {
        announcements: false,
        documents: false,
        songs: false,
        resources: false,
      },
      plugins: ["parish-note"],
    }),
  );
  const external = process.env.GEMEINDE_TEST_DATABASE_URL;
  if (external) {
    const target = new URL(external);
    target.pathname += "_features";
    vi.stubEnv("GEMEINDE_TEST_DATABASE_URL", target.href);
  }
  const server = await startEnvironment();
  const client = new PrismaClient({
    datasources: { db: { url: server.databaseUrl } },
  });
  try {
    const office = await login(
      {
        ...server,
        logs: async () =>
          await (await fetch(server.controlUrl + "/logs")).text(),
      },
      ADMIN,
    );
    expect(await office.json("/api/features")).toEqual({
      announcements: false,
      documents: false,
      agenda: false,
      resources: false,
      songs: false,
    });
    for (const path of [
      "announcements",
      "documents",
      "songs",
      "resources/options",
      "event-types/agenda-teams",
      "my-agenda-tasks",
      "public/document-series/example/latest/ausgabe.pdf",
    ])
      expect((await office.call("/api/" + path)).status).toBe(404);
    const { personId } = await office.json<{ personId: string }>(
      "/api/auth/me",
    );
    const endpoint = "/api/plugins/parish-note/save";
    expect(
      (
        await office.call("/api/admin/settings", "PATCH", {
          name: "Termin",
          reminderHours: 24,
          answerRetentionDays: 30,
          imprintUrl: null,
          privacyUrl: null,
        })
      ).ok,
    ).toBe(true);
    expect(
      (
        await office.call(
          endpoint,
          "POST",
          { note: "X" },
          { "x-simulate-person": personId },
        )
      ).status,
    ).toBe(403);
    expect((await office.call(endpoint, "POST", { note: 1 })).status).toBe(400);
    expect((await office.call(endpoint, "POST", { note: "Termin" })).ok).toBe(
      true,
    );
    expect(
      await client.pluginState.findUnique({ where: { id: "parish-note" } }),
    ).toMatchObject({ revision: 2, data: { note: "Termin", changes: 1 } });
    expect(
      await client.auditLog.findMany({
        where: { model: "PluginState", actorId: personId },
      }),
    ).toMatchObject([{ after: { data: "[geschützt]" } }]);
    expect(
      (
        await office.call("/api/admin/settings", "PATCH", {
          name: "Termin",
          reminderHours: 24,
          answerRetentionDays: 30,
          imprintUrl: null,
          privacyUrl: null,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await office.call("/api/admin/settings", "PATCH", {
          name: "AB",
          reminderHours: 24,
          answerRetentionDays: 30,
          imprintUrl: null,
          privacyUrl: null,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await office.call("/api/admin/settings", "PATCH", {
          name: "Gemeinde",
          reminderHours: 24,
          answerRetentionDays: 30,
          imprintUrl: null,
          privacyUrl: null,
        })
      ).ok,
    ).toBe(true);
  } finally {
    await client.$disconnect();
    await server.stop();
    vi.unstubAllEnvs();
  }
});
