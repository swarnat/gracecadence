import { describe, expect, it } from "vitest";
import { mayExportPeople } from "./export-access.js";

describe("Export der Personenliste", () => {
  it("erlaubt den Export mit einem Exportrecht in beliebigem Bereich", () => {
    expect(
      mayExportPeople([
        { permission: "person.read" },
        { permission: "person.export" },
      ]),
    ).toBe(true);
  });

  it("verweigert den Export ohne Exportrecht", () => {
    expect(mayExportPeople([{ permission: "person.read" }])).toBe(false);
    expect(mayExportPeople([])).toBe(false);
  });
});
