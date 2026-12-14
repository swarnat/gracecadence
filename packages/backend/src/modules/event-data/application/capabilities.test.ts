import { describe, expect, it } from "vitest";
import { canEditEventData, eventDataActor } from "./capabilities.js";

const target = { eventGroupId: "group-1", campusId: "campus-1" };
const principal = (granted: string[], simulation = false) => ({
  simulation,
  allows: (permission: string) => granted.includes(permission),
});

describe("event data capabilities", () => {
  it("lets settings managers manage event types", () => {
    expect(eventDataActor(principal(["settings.manage"]))).toEqual({
      simulation: false,
      canManage: true,
    });
    expect(eventDataActor(principal(["event.data.edit"])).canManage).toBe(
      false,
    );
  });

  it("lets data editors and settings managers edit event data", () => {
    expect(canEditEventData(principal(["event.data.edit"]), target)).toBe(true);
    expect(canEditEventData(principal(["settings.manage"]), target)).toBe(true);
    expect(canEditEventData(principal(["event.read"]), target)).toBe(false);
  });

  it("keeps the simulation read-only", () => {
    expect(canEditEventData(principal(["settings.manage"], true), target)).toBe(
      false,
    );
  });
});
