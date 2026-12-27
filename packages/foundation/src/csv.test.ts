import { expect, it } from "vitest";
import { csvText } from "./csv.js";

it("quotes cells and separates rows for spreadsheets", () => {
  expect(
    csvText([
      ["Name", "Notiz"],
      ["Ada", 'sagt "ja"; gern'],
    ]),
  ).toBe('\uFEFF"Name";"Notiz"\r\n"Ada";"sagt ""ja""; gern"');
});

it("keeps text from becoming a formula", () => {
  expect(csvText([["=1+1", " @cmd", "a=b", ""]])).toBe(
    `\uFEFF"'=1+1";"' @cmd";"a=b";""`,
  );
});
