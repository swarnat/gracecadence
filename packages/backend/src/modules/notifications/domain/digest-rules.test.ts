import { describe, expect, it } from "vitest";
import { isDigestDue } from "./digest-rules.js";

const due = (rhythm: Parameters<typeof isDigestDue>[0], at: string) =>
  isDigestDue(rhythm, new Date(at));

describe("days of the digest", () => {
  it("covers weekly categories on Mondays of the parish", () => {
    // Sunday 23:30 UTC is already Monday in the parish.
    expect(due("WEEKLY", "2027-01-03T23:30:00Z")).toBe(true);
    expect(due("WEEKLY", "2027-01-04T06:00:00Z")).toBe(true);
    expect(due("WEEKLY", "2027-01-05T06:00:00Z")).toBe(false);
  });
  it("covers daily categories every day and declined ones never", () => {
    expect(due("DAILY", "2027-01-05T06:00:00Z")).toBe(true);
    expect(due("IMMEDIATE", "2027-01-05T06:00:00Z")).toBe(true);
    expect(due("NEVER", "2027-01-04T06:00:00Z")).toBe(false);
  });
});
