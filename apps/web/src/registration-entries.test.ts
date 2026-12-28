import { describe, expect, it } from "vitest";
import { blankAnswers } from "./registration-entries";

const start = (...names: string[]) =>
  blankAnswers({
    roles: names.map((name) => ({ id: name, name })),
    fields: [],
    minAge: null,
    maxAge: null,
  }).roleId;

describe("blankAnswers", () => {
  it("starts with the role for participants", () => {
    expect(start("Mitarbeit", "Teilnehmer")).toBe("Teilnehmer");
    expect(start("Küche", "Teilnehmende")).toBe("Teilnehmende");
  });

  it("leaves other roles to choose, unless there is only one", () => {
    expect(start("Gast")).toBe("Gast");
    expect(start("Küche", "Technik")).toBe("");
  });
});
