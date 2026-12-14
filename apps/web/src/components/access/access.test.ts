import { describe, expect, it } from "vitest";
import type { Bundle, EventGroup, GrantInput } from "../../types";
import { explainTarget, grantScopes, simulationStart } from "./access";

const eventGroups = [{ id: "e1", campusId: "c1" }] as unknown as EventGroup[];
const grant: GrantInput = {
  recipientId: "g",
  roleId: null,
  bundleId: "b1",
  level: null,
  permission: "settings.manage",
  scope: "GLOBAL",
  scopeId: null,
};

describe("explainTarget", () => {
  it("builds the target for each scope", () => {
    expect(explainTarget("GROUP", "g1", eventGroups)).toEqual({
      groupIds: ["g1"],
    });
    expect(explainTarget("EVENT_GROUP", "e1", eventGroups)).toEqual({
      eventGroupId: "e1",
      campusId: "c1",
    });
    expect(explainTarget("CAMPUS", "c1", eventGroups)).toEqual({
      campusId: "c1",
    });
    expect(explainTarget("GLOBAL", "x", eventGroups)).toEqual({});
    expect(explainTarget("GROUP", "", eventGroups)).toEqual({});
  });
});

describe("grantScopes", () => {
  it("offers all scopes without a permission", () => {
    expect(grantScopes({ ...grant, permission: null }, true, [])).toEqual([
      "GLOBAL",
      "GROUP",
      "EVENT_GROUP",
      "CAMPUS",
    ]);
  });
  it("limits scopes to the permissions of the single right or bundle", () => {
    const single = grantScopes(grant, true, []);
    expect(single).toContain("GLOBAL");
    const bundles = [
      { id: "b1", entries: [{ permission: "settings.manage" }] },
    ] as unknown as Bundle[];
    expect(grantScopes(grant, false, bundles)).toEqual(single);
  });
});

describe("simulationStart", () => {
  it("opens the first page the person may read", () => {
    expect(simulationStart((p) => p === "person.read")).toBe("/personen");
    expect(simulationStart((p) => p === "calendar.read")).toBe("/kalender");
    expect(simulationStart(() => false)).toBe("/meine-dienste");
  });
});
