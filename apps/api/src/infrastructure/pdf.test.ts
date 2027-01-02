import { expect, it } from "vitest";
import { wrapLines } from "./pdf";

it("breaks lines at spaces and long words anywhere", () => {
  const fits = (line: string) => line.length <= 6;
  expect(wrapLines("Zum Fest am Sonntag", fits)).toEqual([
    "Zum",
    "Fest",
    "am",
    "Sonnta",
    "g",
  ]);
  expect(wrapLines("", fits)).toEqual([""]);
});
