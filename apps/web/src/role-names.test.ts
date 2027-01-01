import { expect, it } from "vitest";
import { roleNames } from "./role-names";

const group = (id: string, ...names: string[]) => ({
  id,
  type: {
    id: "type",
    name: "Team",
    purpose: "TEAM" as const,
    roles: names.map((name) => ({ id: name, name, typeId: "type" })),
  },
});

it("names every role once, or those of one group", () => {
  const groups = [group("a", "Mitglied", "Leitung"), group("b", "Leitung")];
  expect(roleNames(groups)).toEqual(["Leitung", "Mitglied"]);
  expect(roleNames(groups, "b")).toEqual(["Leitung"]);
  expect(roleNames(groups, "")).toEqual(["Leitung", "Mitglied"]);
});
