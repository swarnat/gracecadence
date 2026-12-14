import { describe, expect, it } from "vitest";
import { mayExportPeople } from "./export-access.js";

describe("people list export", () => {
  it("allows the export with an export right in any scope", () => {
    expect(
      mayExportPeople([
        { permission: "person.read" },
        { permission: "person.export" },
      ]),
    ).toBe(true);
  });

  it("denies the export without an export right", () => {
    expect(mayExportPeople([{ permission: "person.read" }])).toBe(false);
    expect(mayExportPeople([])).toBe(false);
  });
});
