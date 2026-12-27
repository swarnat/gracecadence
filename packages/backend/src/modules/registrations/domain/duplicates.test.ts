import { describe, expect, it } from "vitest";
import { possibleDuplicates } from "./duplicates.js";

const ada = {
  id: "ada",
  firstName: "Ada",
  lastName: "Muster",
  email: "ada@example.test",
};

describe("possibleDuplicates", () => {
  it("finds the same name or mail address in any case", () => {
    const named = { ...ada, id: "a", lastName: "MUSTER", email: null };
    const mailed = {
      ...ada,
      id: "b",
      firstName: "A.",
      email: "ADA@example.test",
    };
    expect(possibleDuplicates([ada], [ada, named])).toEqual([ada]);
    expect(possibleDuplicates([ada], [mailed])).toEqual([ada]);
  });

  it("ignores the person and people without a mail address", () => {
    const child = { ...ada, email: null };
    const sibling = { ...child, id: "ben", firstName: "Ben" };
    expect(possibleDuplicates([child], [child, sibling])).toEqual([]);
  });
});
