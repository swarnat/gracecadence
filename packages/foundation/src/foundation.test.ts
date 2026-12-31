import { describe, expect, it } from "vitest";
import {
  hours,
  minutes,
  systemClock,
  assertPeriod,
  assertWritable,
  days,
  errorMessages,
  keysOf,
  pageWindow,
  parishDay,
  parseInput,
  requireAllowed,
  requireFound,
  requirePermission,
  sameText,
  slicePage,
  UseCaseError,
} from "./index.js";

function errorOf(action: () => unknown) {
  try {
    action();
  } catch (error) {
    if (error instanceof UseCaseError) return error;
    throw error;
  }
  throw new Error("Expected a UseCaseError");
}

describe("parseInput", () => {
  const schema = {
    safeParse(value: unknown) {
      const title = (value as { title?: unknown }).title;
      return typeof title === "string" && title
        ? { success: true as const, data: { title } }
        : {
            success: false as const,
            error: { issues: [{ message: "Titel fehlt." }] },
          };
    },
  };

  it("returns the parsed value", () => {
    expect(parseInput(schema, { title: "Ostern" })).toEqual({
      title: "Ostern",
    });
  });

  it("raises invalid with the first issue", () => {
    const error = errorOf(() => parseInput(schema, { title: "" }));
    expect(error.code).toBe("invalid");
    expect(error.message).toBe("Titel fehlt.");
    expect(error.details).toEqual([{ path: "", message: "Titel fehlt." }]);
  });

  it("lists every issue with its path as details", () => {
    const nested = {
      safeParse: () => ({
        success: false as const,
        error: {
          issues: [
            { message: "Fehlt.", path: ["items", 0, "title"] },
            { message: "Zu lang.", path: ["name"] },
          ],
        },
      }),
    };
    expect(errorOf(() => parseInput(nested, {})).details).toEqual([
      { path: "items.0.title", message: "Fehlt." },
      { path: "name", message: "Zu lang." },
    ]);
  });

  it("falls back to the standard text without an issue message", () => {
    const empty = {
      safeParse: () => ({ success: false as const, error: { issues: [] } }),
    };
    expect(errorOf(() => parseInput(empty, {})).message).toBe(
      errorMessages.invalid,
    );
  });
});

describe("principal guards", () => {
  const actor = (simulation: boolean, granted: string[] = []) => ({
    simulation,
    allows: (permission: string) => granted.includes(permission),
  });

  it("rejects writes during a simulation", () => {
    const error = errorOf(() => assertWritable(actor(true)));
    expect(error.code).toBe("forbidden");
    expect(error.message).toBe(errorMessages.readOnly);
    expect(() => assertWritable(actor(false))).not.toThrow();
  });

  it("checks permissions with the standard text", () => {
    expect(() =>
      requirePermission(actor(false, ["song.edit"]), "song.edit"),
    ).not.toThrow();
    const error = errorOf(() => requirePermission(actor(false), "song.edit"));
    expect(error.code).toBe("forbidden");
    expect(error.message).toBe(errorMessages.forbidden);
    expect(errorOf(() => requireAllowed(false, "Nein.")).message).toBe("Nein.");
  });
});

describe("errors", () => {
  it("builds errors with standard texts", () => {
    expect(UseCaseError.notFound()).toMatchObject({
      code: "not_found",
      message: errorMessages.notFound,
    });
    expect(UseCaseError.conflict("Belegt.")).toMatchObject({
      code: "conflict",
      message: "Belegt.",
    });
  });

  it("requires a found value", () => {
    expect(requireFound(0)).toBe(0);
    expect(errorOf(() => requireFound(null)).code).toBe("not_found");
    expect(errorOf(() => requireFound(undefined, "Fehlt.")).message).toBe(
      "Fehlt.",
    );
  });
});

describe("assertPeriod", () => {
  const start = new Date("2026-01-01T10:00:00Z");

  it("accepts an end after the start", () => {
    expect(() =>
      assertPeriod(start, new Date("2026-01-01T11:00:00Z")),
    ).not.toThrow();
  });

  it("rejects an end at or before the start", () => {
    expect(errorOf(() => assertPeriod(start, start)).message).toBe(
      errorMessages.periodOrder,
    );
  });

  it("rejects invalid dates", () => {
    expect(
      errorOf(() => assertPeriod(start, new Date("invalid"))).message,
    ).toBe(errorMessages.periodOrder);
    expect(errorOf(() => assertPeriod(new Date("invalid"), start)).code).toBe(
      "invalid",
    );
  });

  it("limits the length", () => {
    const end = new Date(start.getTime() + days(94));
    const error = errorOf(() => assertPeriod(start, end, { maxDays: 93 }));
    expect(error.code).toBe("invalid");
    expect(() =>
      assertPeriod(start, new Date(start.getTime() + days(93)), {
        maxDays: 93,
      }),
    ).not.toThrow();
  });
});

describe("parishDay", () => {
  it("uses the parish time zone", () => {
    expect(parishDay(new Date("2026-03-28T23:30:00Z"))).toBe("2026-03-29");
    expect(parishDay(new Date("2026-07-01T21:59:00Z"))).toBe("2026-07-01");
    expect(parishDay(new Date("2026-07-01T22:00:00Z"))).toBe("2026-07-02");
  });
});

describe("pagination", () => {
  it("loads one extra row and reports more pages", () => {
    expect(pageWindow(20, 10)).toEqual({ offset: 20, limit: 11 });
    expect(slicePage([1, 2, 3], 2)).toEqual({ items: [1, 2], hasMore: true });
    expect(slicePage([1, 2], 2)).toEqual({ items: [1, 2], hasMore: false });
  });
});

describe("keysOf", () => {
  it("returns the keys of a record", () => {
    expect(keysOf({ a: 1, b: 2 })).toEqual(["a", "b"]);
  });
});

describe("durations and clock", () => {
  it("converts units to milliseconds", () => {
    expect(minutes(2)).toBe(120_000);
    expect(hours(1)).toBe(minutes(60));
    expect(days(1)).toBe(hours(24));
  });

  it("reads the system time", () => {
    const before = Date.now();
    const now = systemClock.now().getTime();
    expect(now).toBeGreaterThanOrEqual(before);
  });
});

describe("sameText", () => {
  it("escapes the wildcards of a pattern", () => {
    expect(sameText(String.raw`a_b%\c`)).toEqual({
      equals: String.raw`a\_b\%\\c`,
      mode: "insensitive",
    });
  });
});
