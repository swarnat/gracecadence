import assert from "node:assert/strict";
import { mkdtemp, mkdir, readdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { cruise } from "dependency-cruiser";
import { ESLint } from "eslint";
import config from "./dependency-cruiser.mjs";

test("checks layer boundaries, module APIs, cycles and Vue imports", async (context) => {
  const fixture = await mkdtemp(join(tmpdir(), "gemeinde-architecture-"));
  context.after(() => rm(fixture, { recursive: true, force: true }));
  const module = "packages/backend/src/modules/agenda/";
  const adapter = "apps/api/src/infrastructure/agenda/agenda-queries.ts";
  const shared = "packages/foundation/src/identity.ts";

  const link = (from, to) => {
    const path = relative(dirname(from), to).replaceAll("\\", "/");
    return path.startsWith(".") ? path : "./" + path;
  };
  const files = new Map([
    [shared, "export type Identity = string;"],
    [
      module + "domain/model.ts",
      `export type { Identity } from "${link(module + "domain/model.ts", shared)}";`,
    ],
    [
      module + "domain/forbidden.ts",
      `import "${link(module + "domain/forbidden.ts", "apps/api/src/database.ts")}";`,
    ],
    [module + "application/handler.ts", 'import "../domain/model";'],
    [
      module + "application/forbidden.ts",
      `export type { Request } from "${link(module + "application/forbidden.ts", "apps/api/src/controller.ts")}";`,
    ],
    [module + "public.ts", 'export * from "./application/handler";'],
    [adapter, "export const query = {};"],
    [
      "apps/api/src/composition/agenda.ts",
      `import "${link("apps/api/src/composition/agenda.ts", adapter)}";`,
    ],
    [
      "apps/api/src/direct-agenda-access.ts",
      `import "${link("apps/api/src/direct-agenda-access.ts", adapter)}";`,
    ],
    ["apps/api/src/event-query.ts", "export const eventQueries = {};"],
    ["apps/api/src/queries.ts", "export const queryRegistry = {};"],
    ["apps/api/src/legacy.controller.ts", 'import "./event-query";'],
    ["apps/api/src/registered.controller.ts", 'import "./queries";'],
    ["apps/api/src/database.ts", "export const database = {};"],
    [
      "apps/api/src/controller.ts",
      `import "${link("apps/api/src/controller.ts", module + "public.ts")}"; export type Request = {};`,
    ],
    [
      "apps/api/src/forbidden.ts",
      `void import("${link("apps/api/src/forbidden.ts", module + "application/handler.ts")}");`,
    ],
    [
      "apps/web/src/forbidden.vue",
      `<script setup lang="ts">import type { Request } from "${link("apps/web/src/forbidden.vue", "apps/api/src/controller.ts")}"; const request: Request = {};</script>`,
    ],
    ["apps/api/src/one.ts", 'import "./two";'],
    ["apps/api/src/old-shared.ts", 'import "@gemeinde/shared";'],
    ["apps/api/src/two.ts", 'import "./one";'],
  ]);
  for (const [name, contents] of files) {
    const path = join(fixture, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, contents);
  }

  const cwd = process.cwd();
  process.chdir(fixture);
  let result;
  try {
    result = await cruise([...files.keys()], {
      ...config.options,
      baseDir: fixture,
      validate: true,
      ruleSet: config,
      outputType: "json",
    });
  } finally {
    process.chdir(cwd);
  }
  const { summary } = JSON.parse(result.output);
  const found = summary.violations.map(({ rule, from }) => [rule.name, from]);
  for (const expected of [
    ["agenda-domain-dependencies", module + "domain/forbidden.ts"],
    ["agenda-application-dependencies", module + "application/forbidden.ts"],
    ["agenda-public-entry-only", "apps/api/src/forbidden.ts"],
    [
      "agenda-adapters-use-composition-root",
      "apps/api/src/direct-agenda-access.ts",
    ],
    ["rest-uses-operation-registries", "apps/api/src/legacy.controller.ts"],
    ["web-uses-public-http-contracts", "apps/web/src/forbidden.vue"],
    ["no-shared-package", "apps/api/src/old-shared.ts"],
  ])
    assert(
      found.some(
        ([name, source]) => name === expected[0] && source === expected[1],
      ),
      JSON.stringify(found),
    );
  assert(found.some(([name]) => name === "no-cycles"));
  assert(
    !found.some(([, from]) =>
      [
        module + "domain/model.ts",
        module + "application/handler.ts",
        module + "public.ts",
        "apps/api/src/controller.ts",
        "apps/api/src/registered.controller.ts",
        "apps/api/src/composition/agenda.ts",
      ].includes(from),
    ),
  );
});

test("blocks direct Prisma writes to memberships and assignments from people and event adapters", async () => {
  const linter = new ESLint();
  const source = [
    "void tx.membership.update({});",
    "void tx['assignmentAttempt']['updateMany']({});",
    "void tx.position.update({});",
    "void tx.position.findMany({});",
    "void tx.appointment.update({});",
    "void tx.person.update({});",
  ].join("\n");
  for (const filePath of [
    "apps/api/src/infrastructure/people/merge.ts",
    "apps/api/src/infrastructure/events/event-commands.ts",
  ]) {
    const [result] = await linter.lintText(source, { filePath });
    assert.deepEqual(
      result.messages
        .filter(({ ruleId }) => ruleId === "no-restricted-syntax")
        .map(({ line }) => line),
      [1, 2, 3],
      filePath,
    );
  }
});

test("binds database write scopes to their adapters and restricts raw SQL and Prisma clients", async () => {
  const linter = new ESLint();
  const [result] = await linter.lintText(
    [
      'import { PrismaClient as Client } from "@prisma/client";',
      'void db.writeOwned("events", actor, save);',
      'void db.joinOwnedWrite("accounts", save);',
      'void db.writeOwned("people", actor, save);',
      'void tx["$queryRawUnsafe"]("SELECT 1");',
      "const { $queryRaw } = tx;",
      "void $queryRaw;",
      'void db.readOwned("accounts", load);',
      'void db.readOwned("audit", load);',
      'void db.readClient("events");',
      'void db.readClient("people");',
      "void db.client;",
      'void db.rawRead("agenda", sql);',
    ].join("\n"),
    { filePath: "apps/api/src/infrastructure/people/merge.ts" },
  );
  assert.deepEqual(
    result.messages
      .filter(({ ruleId }) => ruleId === "architecture/database-ownership")
      .map(({ line }) => line),
    [1, 2, 3, 5, 6, 8, 9, 10, 12, 13],
  );

  const [readModel] = await linter.lintText(
    [
      'import type { Database } from "../../database";',
      "declare const db: Database;",
      "declare const sql: Parameters<Database['rawRead']>[1];",
      'void db.rawRead("agenda", sql);',
    ].join("\n"),
    { filePath: "apps/api/src/infrastructure/agenda/agenda-queries.ts" },
  );
  assert.equal(readModel.errorCount, 0);
});

// Foundation holds technical building blocks only. A new file here needs a
// review that it carries no domain concept; domain rules belong to a module
// or, when web and server share them, to @gemeinde/contracts.
test("keeps packages/foundation free of domain concepts", async () => {
  const directory = "packages/foundation/src";
  const files = (await readdir(directory))
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
    .sort();
  assert.deepEqual(files, [
    "csv.ts",
    "errors.ts",
    "form-fields.ts",
    "image.ts",
    "index.ts",
    "input.ts",
    "objects.ts",
    "pagination.ts",
    "principal.ts",
    // Calendar arithmetic for repeating dates; events and group meetings use it.
    "recurrence.ts",
    "series-rule.ts",
    "time.ts",
  ]);
});

test("keeps Nest exceptions and process.env out of the API core", async () => {
  const linter = new ESLint();
  const source = [
    'import { ForbiddenException } from "@nestjs/common";',
    "export const failure = ForbiddenException;",
    "export const port = process.env.API_PORT;",
  ].join("\n");
  const rulesAt = async (filePath) =>
    (await linter.lintText(source, { filePath }))[0].messages.map(
      ({ ruleId }) => ruleId,
    );
  for (const file of [
    "apps/api/src/access.ts",
    "apps/api/src/database.ts",
    "apps/api/src/mail-outbox.ts",
    "apps/api/src/security.ts",
    "apps/api/src/songs.controller.ts",
  ])
    assert.deepEqual(
      (await rulesAt(file)).filter((rule) => rule?.startsWith("no-restricted")),
      ["no-restricted-imports", "no-restricted-properties"],
      file,
    );
  // config.ts reads the environment; http.ts maps errors to HTTP.
  assert.deepEqual(
    (await rulesAt("apps/api/src/config.ts")).filter((rule) =>
      rule?.startsWith("no-restricted"),
    ),
    ["no-restricted-imports"],
  );
  assert.deepEqual(
    (await rulesAt("apps/api/src/http.ts")).filter((rule) =>
      rule?.startsWith("no-restricted"),
    ),
    ["no-restricted-properties"],
  );
});

test("derives controller input types from contracts and names the session cookie once", async () => {
  const linter = new ESLint();
  const source = [
    'import { Input } from "./http";',
    "export class Example {",
    '  one(@Input("params") { id }: { id: string }) { return id; }',
    '  two(@Input("body") body: { name: string }) { return body; }',
    "}",
    'export const cookie = "gemeinde_session";',
  ].join("\n");
  const messages = (
    await linter.lintText(source, {
      filePath: "apps/api/src/groups.controller.ts",
    })
  )[0].messages.filter(({ ruleId }) => ruleId === "no-restricted-syntax");
  assert.deepEqual(
    messages.map(({ line }) => line),
    [3, 4, 6],
  );
});
