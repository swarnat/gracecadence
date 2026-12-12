import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import process from "node:process";
import { promisify } from "node:util";
import { ESLint } from "eslint";
import prettier from "prettier";

const lint = new ESLint();
const source = [
  'const payload = JSON.parse("{}");',
  "export function read() { return payload.field; }",
  "Promise.resolve(1);",
].join("\n");

test("typed lint catches unsafe access and floating promises in TS, Vue and API tests", async () => {
  for (const [filePath, code] of [
    ["packages/foundation/src/agenda-timeline.ts", source],
    ["apps/api/test/access.test.ts", source],
    [
      "apps/web/src/components/Feedback.vue",
      '<script setup lang="ts">\n' +
        source.replace(
          "export function read() { return payload.field; }",
          "const field = payload.field;",
        ) +
        "\n</script>\n<template>{{ field }}</template>",
    ],
  ]) {
    const [result] = await lint.lintText(code, { filePath });
    const rules = result.messages.map(({ ruleId }) => ruleId);
    for (const expected of [
      "@typescript-eslint/no-unsafe-assignment",
      "@typescript-eslint/no-unsafe-member-access",
      "@typescript-eslint/no-floating-promises",
    ])
      assert(
        rules.includes(expected),
        filePath + "\n" + JSON.stringify(result.messages),
      );
  }
});

test("Prettier owns formatting for TypeScript and Vue", async () => {
  for (const [filepath, code] of [
    [
      "packages/foundation/src/agenda-timeline.ts",
      'export const profile={title:"test",enabled:true}',
    ],
    [
      "apps/web/src/components/Feedback.vue",
      "<template><div><span>Test</span></div></template>",
    ],
  ]) {
    assert.equal(await prettier.check(code, { filepath }), false);
    const formatted = await prettier.format(code, { filepath });
    assert.equal(await prettier.check(formatted, { filepath }), true);
    for (const text of [code, formatted]) {
      const [result] = await lint.lintText(text, { filePath: filepath });
      assert.deepEqual(result.messages, []);
    }
  }
});

test("Knip reports dead files, exports and dependencies in an app workspace", async (context) => {
  const fixture = await mkdtemp(join(tmpdir(), "gemeinde-knip-"));
  context.after(() => rm(fixture, { recursive: true, force: true }));
  const files = {
    "package.json": JSON.stringify({
      name: "test-monorepo",
      private: true,
      workspaces: ["apps/*"],
    }),
    "apps/api/package.json": JSON.stringify({
      name: "@fixture/api",
      dependencies: { "unused-fixture": "1.0.0" },
    }),
    "apps/api/src/main.ts": 'import { used } from "./used.js";\nused();',
    "apps/api/src/used.ts":
      "export function used() {}\nexport const deadExport = 1;",
    "apps/api/src/dead.ts": "export const deadFile = 1;",
  };
  for (const [name, contents] of Object.entries(files)) {
    const file = join(fixture, name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, contents);
  }
  await assert.rejects(
    promisify(execFile)(process.execPath, [
      resolve("node_modules/knip/bin/knip.js"),
      "--directory",
      fixture,
      "--config",
      resolve("knip.jsonc"),
      "--no-progress",
      "--reporter",
      "json",
    ]),
    (error) => {
      assert.equal(error.code, 1);
      const report = JSON.parse(error.stdout);
      assert(report.files.includes("apps/api/src/dead.ts"));
      assert(!report.files.includes("apps/api/src/main.ts"));
      const module = report.issues.find(
        ({ file }) => file === "apps/api/src/used.ts",
      );
      assert(module?.exports.some(({ name }) => name === "deadExport"));
      const manifest = report.issues.find(
        ({ file }) => file === "apps/api/package.json",
      );
      assert(
        manifest?.dependencies.some(({ name }) => name === "unused-fixture"),
      );
      return true;
    },
  );
});

test("Vitest discovers database files in the API workspace and only unit files at the root", async () => {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      resolve("node_modules/vitest/vitest.mjs"),
      "list",
      "--filesOnly",
      "--config",
      "test/vitest.config.ts",
    ],
    { cwd: resolve("apps/api") },
  );
  for (const file of [
    "accounts-auth.test.ts",
    "people-privacy.test.ts",
    "series-occurrence-notices.test.ts",
    "service-scope-reconfirmation.test.ts",
  ])
    assert(
      stdout.includes("test/" + file),
      "Missing API integration test: " + file,
    );
  const { stdout: units } = await promisify(execFile)(process.execPath, [
    resolve("node_modules/vitest/vitest.mjs"),
    "list",
    "--filesOnly",
    "--config",
    "vitest.unit.config.mjs",
  ]);
  assert(
    units.includes(
      "packages/backend/src/modules/events/application/series.test.ts",
    ),
  );
  const unitFiles = units.trim().split("\n");
  assert(
    unitFiles.every((file) => file.includes("/src/")),
    units,
  );
});

test("CI only runs package scripts, so local and CI checks stay identical", async () => {
  const { readFile } = await import("node:fs/promises");
  const workflow = await readFile(".github/workflows/ci.yml", "utf8");
  const { scripts } = JSON.parse(await readFile("package.json", "utf8"));
  const tools = new Set([
    "pnpm install --frozen-lockfile",
    "pnpm exec playwright install --with-deps chromium",
  ]);
  const steps = [...workflow.matchAll(/^\s*- run: (.+)$/gm)].map(
    ([, command]) => command.trim(),
  );
  assert(steps.length > 0);
  for (const command of steps) {
    if (tools.has(command)) continue;
    const match = /^pnpm ([\w:-]+)$/.exec(command);
    assert(match, "Call a package script instead: " + command);
    assert(match[1] in scripts, "Unknown package script: " + command);
  }
});

test("workspaces take shared tool and library versions from the pnpm catalog", async () => {
  const { readFile, readdir } = await import("node:fs/promises");
  const workspace = await readFile("pnpm-workspace.yaml", "utf8");
  const catalog = [
    ...workspace
      .slice(workspace.indexOf("catalog:"))
      .matchAll(/^ {2}"?([@\w/.-]+)"?:/gm),
  ].map(([, name]) => name);
  const manifests = ["package.json"];
  for (const dir of ["apps", "packages"])
    for (const name of await readdir(dir))
      manifests.push(`${dir}/${name}/package.json`);
  const drift = [];
  for (const manifest of manifests) {
    const pkg = JSON.parse(await readFile(manifest, "utf8"));
    for (const section of ["dependencies", "devDependencies"])
      for (const [name, version] of Object.entries(pkg[section] ?? {}))
        if (catalog.includes(name) && version !== "catalog:")
          drift.push(`${manifest}: ${name}@${version}`);
  }
  assert.deepEqual(drift, [], "Use catalog: for these dependencies");
});
