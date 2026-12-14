import { describe, expect, it } from "vitest";
import { administrationActor } from "./commands.js";

const principal = (granted: Record<string, number>) => ({
  simulation: false,
  allows: (permission: string, _target?: unknown, level = 1) =>
    (granted[permission] ?? 0) >= level,
});

describe("administrationActor", () => {
  it("derives settings management", () => {
    expect(
      administrationActor(principal({ "settings.manage": 1 }))
        .canManageSettings,
    ).toBe(true);
    expect(administrationActor(principal({})).canManageSettings).toBe(false);
  });

  it("needs audit reading and full person reading for the audit log", () => {
    expect(
      administrationActor(principal({ "audit.read": 1, "person.read": 5 }))
        .canReadAudit,
    ).toBe(true);
    expect(
      administrationActor(principal({ "audit.read": 1, "person.read": 4 }))
        .canReadAudit,
    ).toBe(false);
    expect(
      administrationActor(principal({ "person.read": 5 })).canReadAudit,
    ).toBe(false);
  });
});
