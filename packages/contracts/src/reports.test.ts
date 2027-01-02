import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { factRules, metrics, usageLists } from "./reports.js";

const page = readFileSync(
  new URL("../../../pages/auswertungen.md", import.meta.url),
  "utf8",
);

it("counts exactly what the handbook says", () => {
  const rows = [...page.matchAll(/^\| (.+?) +\| (.+?) +\|$/gmu)].map(
    ([, label, rule]) => [label, rule],
  );
  // The first two rows are the head of the table.
  expect(rows.slice(2)).toEqual(
    Object.values(metrics).map(({ label, rule }) => [label, rule]),
  );
  for (const rule of Object.values(factRules)) expect(page).toContain(rule);
  for (const { label, rule } of Object.values(usageLists))
    expect(page).toContain(`**${label}:** ${rule}`);
});
