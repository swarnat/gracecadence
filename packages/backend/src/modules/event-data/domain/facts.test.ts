import type { EventField } from "@gemeinde/contracts/event-data";
import { describe, expect, it } from "vitest";
import {
  assertFactFields,
  assertFactValues,
  factsOf,
  newFactFields,
} from "./facts.js";

const field = (id: string, change: Partial<EventField> = {}): EventField => ({
  id,
  label: "Besucher",
  kind: "NUMBER",
  required: false,
  archived: false,
  options: [],
  inList: false,
  fact: { kindId: "visitors", unit: "COUNT" },
  ...change,
});
const money = { fact: { kindId: "offering", unit: "EURO" } } as const;

describe("assertFactValues", () => {
  it("accepts 0, whole counts and amounts to the cent", () => {
    const fields = [field("a"), field("b", money)];
    for (const values of [{}, { a: 0, b: 0 }, { a: 120, b: 1234.56 }] as Record<
      string,
      number
    >[])
      expect(() => assertFactValues(fields, values)).not.toThrow();
  });

  it.each([{ a: -1 }, { a: 1.5 }, { b: -0.01 }, { b: 1.234 }])(
    "rejects %o",
    (values) => {
      expect(() =>
        assertFactValues(
          [field("a"), field("b", money)],
          Object.fromEntries(Object.entries(values)),
        ),
      ).toThrow(/ab 0/u);
    },
  );
});

describe("assertFactFields", () => {
  it("allows one visible number field per kind without a default value", () => {
    expect(() =>
      assertFactFields([field("a"), field("b", { archived: true })], []),
    ).not.toThrow();
    for (const fields of [
      [field("a"), field("b")],
      [field("a", { kind: "TEXT" })],
      [field("a", { defaultValue: 10 })],
    ])
      expect(() => assertFactFields(fields, [])).toThrow();
    expect(() => assertFactFields([], [field("a")])).toThrow();
  });
});

describe("newFactFields", () => {
  it("names fields that start to feed another number", () => {
    const plain = field("a", { fact: undefined });
    expect(newFactFields([field("a")], [plain])).toEqual([field("a")]);
    expect(newFactFields([field("a")], [field("a")])).toEqual([]);
    expect(newFactFields([plain], [field("a")])).toEqual([]);
    const other = field("a", { fact: { kindId: "visitors", unit: "EURO" } });
    expect(newFactFields([other], [field("a")])).toEqual([other]);
  });
});

describe("factsOf", () => {
  it("tells a missing entry apart from 0", () => {
    const visitors = (values: Record<string, number>) =>
      factsOf([field("a")], values).get("visitors")?.value;
    expect(visitors({})).toBeNull();
    expect(visitors({ a: 0 })).toBe(0);
  });

  it("keeps the values of a hidden field without asking for more", () => {
    const hidden = field("old", { archived: true });
    expect(factsOf([hidden], {}).size).toBe(0);
    expect(factsOf([hidden], { old: 7 }).get("visitors")?.value).toBe(7);
    expect(factsOf([field("a"), hidden], { old: 7 }).get("visitors")).toEqual({
      label: "Besucher",
      value: 7,
    });
  });

  it("prefers the field in use, whatever the order", () => {
    const hidden = field("old", { archived: true });
    for (const fields of [
      [hidden, field("a")],
      [field("a"), hidden],
    ])
      expect(factsOf(fields, { old: 10, a: 20 }).get("visitors")?.value).toBe(
        20,
      );
  });
});
