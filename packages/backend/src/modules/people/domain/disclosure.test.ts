import { describe, expect, it } from "vitest";
import { changedFields } from "./disclosure.js";

const fields = ["firstName", "campusId", "email", "phone"] as const;

describe("changed profile fields", () => {
  it("lists only fields that differ", () => {
    expect(
      changedFields(
        fields,
        { firstName: "Ada", phone: "1", campusId: "a", archivedAt: null },
        { firstName: "Ada", phone: "2", campusId: null, archivedAt: "2027" },
      ),
    ).toEqual([
      { field: "campusId", before: "a", after: null },
      { field: "phone", before: "1", after: "2" },
    ]);
  });

  it("treats a new record and erased contents as empty", () => {
    expect(
      changedFields(fields, null, { firstName: "Ada", email: "" }),
    ).toEqual([{ field: "firstName", before: null, after: "Ada" }]);
    expect(changedFields(fields, null, null)).toEqual([]);
  });
});
