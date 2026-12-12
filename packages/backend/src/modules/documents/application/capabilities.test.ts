import { describe, expect, it } from "vitest";
import { documentActor } from "./capabilities.js";

const principal = (...granted: string[]) => ({
  simulation: true,
  allows: (permission: string) => granted.includes(permission),
});

describe("documentActor", () => {
  it("grants document management to document and settings managers", () => {
    expect(documentActor(principal("document.manage"))).toEqual({
      simulation: true,
      canManage: true,
    });
    expect(documentActor(principal("settings.manage")).canManage).toBe(true);
    expect(documentActor(principal("document.read")).canManage).toBe(false);
  });
});
