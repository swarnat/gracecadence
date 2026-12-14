import { describe, expect, it } from "vitest";
import { serviceCapabilities } from "./capabilities.js";

type Grant = { permission: string; eventGroupId?: string; level?: number };
const principal = (...grants: Grant[]) => ({
  simulation: false,
  allows: (permission: string, target?: { eventGroupId?: string }, level = 1) =>
    grants.some(
      (grant) =>
        grant.permission === permission &&
        (grant.level ?? 1) >= level &&
        (!grant.eventGroupId || grant.eventGroupId === target?.eventGroupId),
    ),
});
const event = { campusId: null, eventGroupId: "sunday" };
const person = { campusId: null, groupIds: [] };

describe("serviceCapabilities", () => {
  it("scopes assigning, answering and swapping to the event", () => {
    const can = serviceCapabilities(
      principal(
        { permission: "service.assign", eventGroupId: "sunday" },
        { permission: "service.respond" },
      ),
    );
    expect(can.canAssign(event)).toBe(true);
    expect(can.canAssign({ eventGroupId: "youth" })).toBe(false);
    expect(can.canRespond(event)).toBe(true);
    expect(can.canSwap(event)).toBe(false);
  });

  it("needs service.manage for the catalog", () => {
    expect(
      serviceCapabilities(
        principal({ permission: "service.manage" }),
      ).canManage(),
    ).toBe(true);
    expect(serviceCapabilities(principal()).canManage()).toBe(false);
  });

  it("shows absence reasons only with the most detailed person level", () => {
    const office = serviceCapabilities(
      principal(
        { permission: "absence.edit" },
        { permission: "person.read", level: 3 },
      ),
    );
    expect(office.canEditAbsence(person)).toBe(true);
    expect(office.canReadAbsenceReason(person)).toBe(false);
    expect(
      serviceCapabilities(
        principal({ permission: "person.read", level: 4 }),
      ).canReadAbsenceReason(person),
    ).toBe(true);
  });
});
