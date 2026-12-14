import { UseCaseError } from "@gemeinde/foundation";
import { describe, expect, it } from "vitest";
import {
  accessManagerDates,
  lastAccessManagerMessage,
  preserveAccessManagers,
} from "./access-managers.js";

describe("access managers", () => {
  it("checks today and later effective days once", () => {
    expect(
      accessManagerDates("2026-05-10", [
        "2026-05-01",
        "2026-05-12",
        "2026-05-12",
        "2026-05-10",
      ]),
    ).toEqual(["2026-05-10", "2026-05-12"]);
  });

  it("rejects a change that removes the last manager", async () => {
    let managers = 1;
    const change = preserveAccessManagers({
      today: "2026-05-10",
      dates: [],
      hasManager: () => Promise.resolve(managers > 0),
      work: () => {
        managers = 0;
        return Promise.resolve("done");
      },
    });
    await expect(change).rejects.toEqual(
      UseCaseError.conflict(lastAccessManagerMessage),
    );
  });

  it("allows changes that keep a manager or had none before", async () => {
    const covered = new Set(["2026-05-10"]);
    await expect(
      preserveAccessManagers({
        today: "2026-05-10",
        dates: ["2026-06-01"],
        hasManager: (date) => Promise.resolve(covered.has(date)),
        work: () => Promise.resolve(42),
      }),
    ).resolves.toBe(42);
  });
});
