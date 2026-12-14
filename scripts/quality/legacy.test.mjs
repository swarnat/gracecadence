import process from "node:process";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import { test } from "node:test";
import { promisify } from "node:util";
import { ESLint } from "eslint";
import playwright from "eslint-plugin-playwright";
import sonarjs from "eslint-plugin-sonarjs";
import { structureRules, testRules } from "../../eslint.config.mjs";
import { legacy } from "./legacy.mjs";

const run = promisify(execFile);

function overrideFor(key, files) {
  if (key === "tests/playwright")
    return {
      config: { ...playwright.configs["flat/recommended"], files },
      matches: (ruleId) => ruleId?.startsWith("playwright/"),
    };
  const [rule, options] =
    key in testRules ? testRules[key] : [key, structureRules[key]];
  assert(options, "Unknown rule in legacy.mjs: " + key);
  return {
    config: { files, plugins: { sonarjs }, rules: { [rule]: options } },
    matches: (ruleId) => ruleId === rule,
  };
}

test("legacy exceptions only list existing files that still break their rule", async () => {
  const stale = [];
  for (const [key, files] of Object.entries(legacy)) {
    assert.notEqual(files.length, 0, "Delete the empty key " + key);
    assert.equal(new Set(files).size, files.length, "Duplicate in " + key);
    for (const file of files)
      await access(file).catch(() => stale.push(key + ": " + file));
    const { config, matches } = overrideFor(key, files);
    const results = await new ESLint({ overrideConfig: config }).lintFiles(
      files,
    );
    for (const result of results)
      if (!result.messages.some(({ ruleId }) => matches(ruleId)))
        stale.push(
          key + ": " + result.filePath.replace(process.cwd() + "/", ""),
        );
  }
  assert.deepEqual(
    stale,
    [],
    "Remove these entries from scripts/quality/legacy.mjs; the files meet the rule now.",
  );
});

test("legacy exceptions never grow compared with master", async (context) => {
  const base = await run("git", [
    "show",
    "origin/master:scripts/quality/legacy.mjs",
  ]).catch(() => undefined);
  if (!base) {
    context.skip("master has no legacy list yet");
    return;
  }
  const previous = Object.fromEntries(
    Object.entries(
      JSON.parse(
        base.stdout
          .slice(base.stdout.indexOf("{"), base.stdout.lastIndexOf("}") + 1)
          .replace(/,(\s*[}\]])/g, "$1"),
      ),
    ),
  );
  const added = Object.entries(legacy).flatMap(([key, files]) =>
    files
      .filter((file) => !(previous[key] ?? []).includes(file))
      .map((file) => key + ": " + file),
  );
  assert.deepEqual(
    added,
    [],
    "New code must meet the structure rules. Split it instead of adding exceptions.",
  );
});
