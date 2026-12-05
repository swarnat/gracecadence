import { table } from "node:console";
import { readFile, writeFile } from "node:fs/promises";
import { relative, sep } from "node:path";
import { cwd } from "node:process";

const reports = "coverage/unit";
const metrics = ["statements", "branches", "functions", "lines"];
const names = [
  "apps/api",
  "apps/web",
  "packages/backend",
  "packages/contracts",
  "packages/foundation",
  "packages/shared",
];
const raw = JSON.parse(
  await readFile(reports + "/coverage-summary.json", "utf8"),
);
const files = Object.entries(raw).filter(([path]) => path !== "total");
const summary = Object.fromEntries(
  names.map((workspace) => {
    const sources = files.filter(([path]) =>
      relative(cwd(), path).startsWith(workspace.split("/").join(sep) + sep),
    );
    if (!sources.length) throw new Error("Missing coverage for " + workspace);
    const counts = Object.fromEntries(
      metrics.map((metric) => {
        const total = sources.reduce(
          (sum, [, source]) => sum + source[metric].total,
          0,
        );
        const covered = sources.reduce(
          (sum, [, source]) => sum + source[metric].covered,
          0,
        );
        return [
          metric,
          {
            covered,
            total,
            pct: total ? Math.round((10000 * covered) / total) / 100 : null,
          },
        ];
      }),
    );
    return [workspace, { files: sources.length, ...counts }];
  }),
);
table(
  Object.fromEntries(
    Object.entries(summary).map(([workspace, row]) => [
      workspace,
      Object.fromEntries([
        ["files", row.files],
        ...metrics.map((metric) => [metric, row[metric].pct]),
      ]),
    ]),
  ),
);
await writeFile(
  reports + "/workspaces.json",
  JSON.stringify({ total: raw.total, ...summary }, null, 2) + "\n",
);
