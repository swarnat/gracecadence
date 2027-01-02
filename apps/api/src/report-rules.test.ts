import { readFileSync } from "node:fs";
import { join } from "node:path";
import { metrics } from "@gemeinde/contracts/reports";
import { describe, expect, it } from "vitest";

const page = readFileSync(
  join(__dirname, "../../../pages/auswertungen.md"),
  "utf8",
);

describe("documented metrics", () => {
  it("explains each number with the rule the report shows", () => {
    const rows = page
      .split("\n")
      .filter((line) => line.startsWith("| "))
      .map((line) =>
        line
          .split("|")
          .slice(1, -1)
          .map((cell) => cell.trim()),
      )
      .slice(2);
    expect(rows).toEqual(
      Object.values(metrics).map(({ label, rule }) => [label, rule]),
    );
  });
});
