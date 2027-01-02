import { expect, it } from "vitest";
import { uniqueNamed } from "./unique";

it("lists every entry once and by name", () => {
  const south = { id: "2", name: "Süd" };
  const north = { id: "1", name: "Nord" };
  expect(uniqueNamed([south, null, north, { ...south }])).toEqual([
    north,
    south,
  ]);
});
