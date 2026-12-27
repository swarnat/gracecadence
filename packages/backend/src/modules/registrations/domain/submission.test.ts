import { expect, it } from "vitest";
import { sameEntries } from "./submission.js";

const ada = { personId: "ada", roleId: "guest", values: { a: "x", b: true } };
const ben = { personId: "ben", roleId: "guest", values: {} };

it("ignores the order, surrounding blanks and empty answers", () => {
  const again = { ...ada, values: { b: true, a: " x ", c: "" } };
  expect(sameEntries([ada, ben], [ben, again])).toBe(true);
});

it("notices other people, roles and answers", () => {
  expect(sameEntries([ada, ben], [ada])).toBe(false);
  expect(sameEntries([ada], [{ ...ada, roleId: "staff" }])).toBe(false);
  expect(sameEntries([ada], [{ ...ada, values: { a: "y", b: true } }])).toBe(
    false,
  );
});
