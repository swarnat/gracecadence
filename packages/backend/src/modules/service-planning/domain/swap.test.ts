import type { PositionState as ContractPositionState } from "@gemeinde/contracts/service-planning-views";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  swapApproval,
  swapPossible,
  swapResponse,
  type PositionState,
  type SwapTarget,
} from "./swap.js";

const now = new Date("2026-12-05T10:00:00Z");
const later = new Date("2026-12-06T10:00:00Z");
const target: SwapTarget = {
  attemptState: "ACCEPTED",
  superseded: false,
  positionState: "ACCEPTED",
  archived: false,
  startsAt: later,
};

describe("swapPossible", () => {
  it("allows offering an accepted future assignment", () => {
    expect(swapPossible(target, now)).toBe(true);
  });

  it("requires the SWAP_PENDING state during a pending swap", () => {
    expect(swapPossible(target, now, "pending")).toBe(false);
    expect(
      swapPossible(
        { ...target, positionState: "SWAP_PENDING" },
        now,
        "pending",
      ),
    ).toBe(true);
    expect(
      swapPossible({ ...target, positionState: "SWAP_PENDING" }, now),
    ).toBe(false);
  });

  it.each([
    ["nicht zugesagt", { attemptState: "REQUESTED" }],
    ["abgelöst", { superseded: true }],
    ["archiviert", { archived: true }],
    ["begonnen", { startsAt: now }],
    ["offene Position", { positionState: "OPEN" }],
  ] satisfies [string, Partial<SwapTarget>][])(
    "rejects when the assignment is %s",
    (_, change) => {
      expect(swapPossible({ ...target, ...change }, now)).toBe(false);
    },
  );
});

describe("swapResponse", () => {
  const offer = { answer: null, status: "OFFERED", expiresAt: later };

  it("accepts a first answer and ignores repeats", () => {
    expect(swapResponse(offer, "ACCEPTED", now)).toBe(true);
    expect(
      swapResponse({ ...offer, answer: "ACCEPTED" }, "ACCEPTED", now),
    ).toBe(false);
  });

  it("rejects changed, expired or closed offers", () => {
    expect(() =>
      swapResponse({ ...offer, answer: "ACCEPTED" }, "DECLINED", now),
    ).toThrow("nicht mehr verfügbar");
    expect(() =>
      swapResponse({ ...offer, expiresAt: now }, "ACCEPTED", now),
    ).toThrow("nicht mehr verfügbar");
    expect(() =>
      swapResponse({ ...offer, status: "DECLINED" }, "ACCEPTED", now),
    ).toThrow("nicht mehr verfügbar");
  });
});

describe("swapApproval", () => {
  it("decides only awaiting, unexpired swaps", () => {
    expect(swapApproval("AWAITING_APPROVAL", true, later, now)).toBe(true);
    expect(swapApproval("ACCEPTED", true, later, now)).toBe(false);
    expect(swapApproval("DECLINED", false, later, now)).toBe(false);
    expect(() => swapApproval("AWAITING_APPROVAL", true, now, now)).toThrow(
      "nicht mehr freigegeben",
    );
    expect(() => swapApproval("OFFERED", true, later, now)).toThrow(
      "nicht mehr freigegeben",
    );
  });
});

describe("PositionState", () => {
  it("matches the position states of the contract", () => {
    expectTypeOf<PositionState>().toEqualTypeOf<ContractPositionState>();
  });
});
