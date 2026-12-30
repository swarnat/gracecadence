import { describe, expect, it } from "vitest";
import { matchingChoices, personChoices } from "./option-search";

const people = personChoices([
  { id: "1", firstName: "Jörg", lastName: "Müller" },
  { id: "2", firstName: "Anna", lastName: "Mühlbauer" },
  { id: "3", firstName: "René", lastName: "Groß" },
]);
const found = (typed: string) =>
  matchingChoices(people, typed).map(({ id }) => id);

describe("search in choices", () => {
  it("finds parts of names without regard to case and accents", () => {
    expect(found("mü")).toEqual(["1", "2"]);
    expect(found("MUL")).toEqual(["1"]);
    expect(found("rene")).toEqual(["3"]);
    expect(found("groß")).toEqual(["3"]);
  });

  it("finds words in any order", () => {
    expect(found("müller jörg")).toEqual(["1"]);
    expect(found("anna müller")).toEqual([]);
  });

  it("shows everything until something is typed", () => {
    expect(found("  ")).toEqual(["1", "2", "3"]);
  });
});
