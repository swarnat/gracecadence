import {
  ForbiddenException,
  UnauthorizedException,
  type ExecutionContext,
} from "@nestjs/common";
import { from, lastValueFrom } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import type { Access, Actor, Effective } from "./access";
import type { Auth } from "./auth";
import type { Database } from "./database";
import { WriteAuthorization } from "./security";

const right: Effective = {
  permission: "person.edit",
  scope: { kind: "GROUP", id: "team" },
  level: 3,
  grantId: "grant",
  groupId: "recipient",
  groupName: "Teamverwaltung",
  roleId: "role",
  roleName: "Leitung",
  bundleName: null,
};

function writeAuthorization(
  sessionActive: boolean,
  currentRights: Effective[],
) {
  const actor: Actor = {
    personId: "person",
    accountId: "account",
    sessionId: "session",
    simulation: false,
    name: "Leitung",
    totpEnabled: true,
    rights: [right],
  };
  let checkWrite!: () => Promise<void>;
  const db = {
    withWriteCheck: <T>(check: () => Promise<void>, execute: () => T) => {
      checkWrite = check;
      return execute();
    },
  };
  const auth = { isCurrentSession: vi.fn().mockResolvedValue(sessionActive) };
  const access = { resolve: vi.fn().mockResolvedValue(currentRights) };
  const guard = new WriteAuthorization(
    db as unknown as Database,
    auth as unknown as Auth,
    access as unknown as Access,
  );
  const context = {
    switchToHttp: () => ({ getRequest: () => ({ method: "PATCH", actor }) }),
  } as unknown as ExecutionContext;
  const mutate = vi.fn(() => ({ ok: true }));
  const result = lastValueFrom(
    guard.intercept(context, {
      handle: () => from(checkWrite().then(mutate)),
    }),
  );
  return { result, mutate, access };
}

describe("Rechteprüfung im Schreibvorgang", () => {
  it("weist eine inzwischen beendete Sitzung ab", async () => {
    const { result, mutate } = writeAuthorization(false, [right]);
    await expect(result).rejects.toBeInstanceOf(UnauthorizedException);
    expect(mutate).not.toHaveBeenCalled();
  });

  it("liest Berechtigungen live und stoppt die Änderung nach einem Rechteentzug", async () => {
    const { result, mutate, access } = writeAuthorization(true, []);
    await expect(result).rejects.toBeInstanceOf(ForbiddenException);
    expect(access.resolve).toHaveBeenCalledWith("person", undefined, true);
    expect(mutate).not.toHaveBeenCalled();
  });

  it("führt die Änderung bei fortbestehenden Rechten aus", async () => {
    const { result, mutate } = writeAuthorization(true, [right]);
    await expect(result).resolves.toEqual({ ok: true });
    expect(mutate).toHaveBeenCalledOnce();
  });
});
