import {
  calendarPermissions,
  type Permission,
} from "@gemeinde/contracts/access";
import { beforeEach, describe, expect, it } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useSession } from "./session";
import type { Actor } from "./types";

function right(
  permission: Permission,
  scope: Actor["rights"][number]["scope"],
) {
  return {
    permission,
    level: 5,
    scope,
    grantId: "g",
    groupId: "u",
    groupName: "Team",
    roleId: "r",
    roleName: "Rolle",
    bundleName: null,
  };
}

function signIn(rights: Actor["rights"], simulation = false) {
  const session = useSession();
  session.actor = {
    personId: "p1",
    name: "Anna",
    simulation,
    totpEnabled: false,
    secondFactorMissing: false,
    rights,
  };
  return session;
}

describe("session store", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("is read-only only while simulating", () => {
    expect(useSession().readOnly).toBe(false);
    expect(signIn([]).readOnly).toBe(false);
    expect(signIn([], true).readOnly).toBe(true);
  });

  it("checks a list of permissions against the target scope", () => {
    const session = signIn([
      right("event.read", { kind: "EVENT_GROUP", id: "eg1" }),
    ]);
    expect(session.canAny(calendarPermissions, { eventGroupId: "eg1" })).toBe(
      true,
    );
    expect(session.canAny(calendarPermissions, { eventGroupId: "eg2" })).toBe(
      false,
    );
    expect(session.canAny(calendarPermissions)).toBe(false);
    expect(session.hasAny(calendarPermissions)).toBe(true);
    expect(session.hasAny(["song.edit"])).toBe(false);
  });

  it("grants global rights for every target", () => {
    const session = signIn([right("calendar.read", { kind: "GLOBAL" })]);
    expect(session.canAny(calendarPermissions)).toBe(true);
    expect(session.canAny(calendarPermissions, { campusId: "c1" })).toBe(true);
  });

  it("denies everything without an actor", () => {
    const session = useSession();
    expect(session.canAny(calendarPermissions)).toBe(false);
    expect(session.hasAny(calendarPermissions)).toBe(false);
  });
});
