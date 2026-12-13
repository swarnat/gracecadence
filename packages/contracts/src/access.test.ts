import { describe, expect, it } from "vitest";
import {
  level,
  matchesScope,
  permission,
  permissions,
  scopes,
} from "./access.js";
import { personFields } from "./people.js";

describe("permission catalogue", () => {
  it("uses unique keys with named scopes and field levels", () => {
    expect(new Set(permission.options).size).toBe(permission.options.length);
    expect(permission.options).toEqual(Object.keys(permissions));
    for (const entry of Object.values(permissions)) {
      expect(entry.description.length).toBeGreaterThan(0);
      expect(entry.scopes.length).toBeGreaterThan(0);
      expect(entry.scopes.every((scope) => scopes.includes(scope))).toBe(true);
      expect(level.safeParse(entry.level).success).toBe(true);
    }
    expect(permissions["song.assign"].scopes).toContain("EVENT_GROUP");
    expect(permissions["post.publish"].scopes).toContain("GROUP");
    expect(permissions["service.assign"].scopes).toContain("EVENT_GROUP");
    expect(permissions["agenda.edit"].scopes).toContain("EVENT_GROUP");
    expect(permissions["absence.edit"].scopes).toContain("GROUP");
    expect(permissions["resource.approve"].scopes).toContain("GROUP");
    expect(personFields.officeNote).toBe(5);
  });

  it("distinguishes groups, event groups and campuses", () => {
    const target = {
      groupIds: ["team"],
      eventGroupId: "sonntag",
      campusId: "nord",
    };
    expect(matchesScope({ kind: "GLOBAL" }, target)).toBe(true);
    expect(matchesScope({ kind: "GROUP", id: "team" }, target)).toBe(true);
    expect(matchesScope({ kind: "EVENT_GROUP", id: "team" }, target)).toBe(
      false,
    );
    expect(matchesScope({ kind: "CAMPUS", id: "nord" }, target)).toBe(true);
    expect(matchesScope({ kind: "CAMPUS" }, target)).toBe(false);
  });
});
