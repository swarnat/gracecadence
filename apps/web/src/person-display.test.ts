import { describe, expect, it } from "vitest";
import { displayField } from "./person-display";
import type { Directory, Person } from "./types";

const directory = {
  campuses: [{ id: "c1", name: "Nord" }],
  statuses: [{ id: "s1", name: "Mitglied" }],
} as unknown as Directory;
const row = {
  firstName: "Anna",
  campusId: "c1",
  statusId: "s1",
  phone: null,
} as unknown as Person;

describe("displayField", () => {
  it("shows names for campus and status", () => {
    expect(displayField(directory, row, "campusId")).toBe("Nord");
    expect(displayField(directory, row, "statusId")).toBe("Mitglied");
  });
  it("shows plain values and empty text for missing ones", () => {
    expect(displayField(directory, row, "firstName")).toBe("Anna");
    expect(displayField(directory, row, "phone")).toBe("");
    expect(displayField(undefined, undefined, "campusId")).toBe("");
  });
});
