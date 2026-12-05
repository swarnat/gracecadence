import { describe, expect, it } from "vitest";
import { swapApproval, swapPossible, swapResponse } from "./swap.js";

const now = new Date("2026-12-05T10:00:00Z");
const later = new Date("2026-12-06T10:00:00Z");
const target = {
  attemptState: "ACCEPTED",
  superseded: false,
  positionState: "ACCEPTED",
  archived: false,
  startsAt: later,
};

describe("swapPossible", () => {
  it("erlaubt das Anbieten eines zugesagten, künftigen Dienstes", () => {
    expect(swapPossible(target, now)).toBe(true);
  });

  it("verlangt im laufenden Tausch den Zustand SWAP_PENDING", () => {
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
  ])("lehnt ab, wenn der Dienst %s ist", (_, change) => {
    expect(swapPossible({ ...target, ...change }, now)).toBe(false);
  });
});

describe("swapResponse", () => {
  const offer = { answer: null, status: "OFFERED", expiresAt: later };

  it("nimmt eine erste Antwort an und ignoriert Wiederholungen", () => {
    expect(swapResponse(offer, "ACCEPTED", now)).toBe(true);
    expect(
      swapResponse({ ...offer, answer: "ACCEPTED" }, "ACCEPTED", now),
    ).toBe(false);
  });

  it("lehnt geänderte, abgelaufene oder geschlossene Angebote ab", () => {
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
  it("entscheidet nur wartende, nicht abgelaufene Tausche", () => {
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
