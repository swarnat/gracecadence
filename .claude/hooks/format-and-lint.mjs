#!/usr/bin/env node
// PostToolUse hook: formats the edited file and reports lint errors back to the agent.
import process from "node:process";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, relative } from "node:path";

const input = JSON.parse(readFileSync(0, "utf8"));
const file = input.tool_input?.file_path;
const project = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
if (!file || !existsSync(file) || relative(project, file).startsWith(".."))
  process.exit(0);
// Lint from the checkout that contains the file, so agent worktrees under
// .claude/worktrees use their own config instead of the ignored path.
const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
  cwd: dirname(file),
  encoding: "utf8",
}).trim();
if (!existsSync(`${root}/node_modules/.bin/prettier`)) process.exit(0);

const run = (bin, args) =>
  execFileSync(`${root}/node_modules/.bin/${bin}`, args, {
    cwd: root,
    encoding: "utf8",
    stdio: "pipe",
  });

try {
  if (/\.(ts|mts|cts|mjs|js|vue|css|md|json|ya?ml)$/.test(file))
    run("prettier", ["--write", "--ignore-unknown", file]);
  if (
    /\.(ts|mts|cts|mjs|vue)$/.test(file) &&
    !file.endsWith("api.generated.ts")
  )
    run("eslint", ["--max-warnings", "0", "--fix", file]);
  if (/\.(css|vue)$/.test(file) && /apps\/web\/src\//.test(file))
    run("stylelint", ["--fix", file]);
} catch (error) {
  process.stderr.write(
    `${error.stdout ?? ""}${error.stderr ?? ""}`.trim() || String(error),
  );
  process.exit(2);
}
