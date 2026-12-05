import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import { noon } from "./date";

export type EventField = z.infer<typeof dto.eventField>;
export type FieldValue = z.infer<typeof dto.customValue>;
export type FieldValues = z.infer<typeof dto.customValues>;
export type FieldDraft = Omit<EventField, "options"> & { optionText: string };
export type DisplayField = Pick<EventField, "id" | "label" | "kind"> & {
  value: FieldValue;
  archived?: boolean;
};

export const fieldKinds = {
  TEXT: "Kurzer Text",
  NOTE: "Langer Text",
  NUMBER: "Zahl",
  DATE: "Datum",
  YES_NO: "Ja / Nein",
  CHOICE: "Auswahlliste",
} satisfies Record<EventField["kind"], string>;

const date = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "medium",
  timeZone: "Europe/Berlin",
});
const number = new Intl.NumberFormat("de-DE", { maximumSignificantDigits: 16 });

export function displayValue(
  kind: EventField["kind"],
  value: FieldValue | undefined,
) {
  if (value === undefined) return "–";
  if (typeof value === "boolean") return value ? "Ja" : "Nein";
  if (typeof value === "number") return number.format(value);
  return kind === "DATE" ? date.format(noon(value)) : value;
}

export function displayFields(
  fields: EventField[],
  values: FieldValues,
): DisplayField[] {
  return fields.flatMap(({ id, kind, label, archived }) => {
    const value = values[id];
    return Object.hasOwn(values, id) && value !== undefined
      ? [{ id, kind, label, archived, value }]
      : [];
  });
}

export function activeValues(
  fields: EventField[],
  values: FieldValues,
  clear: string[],
): Record<string, FieldValue | null> {
  const result: Record<string, FieldValue | null> = {};
  for (const { id, archived } of fields) {
    if (archived && clear.includes(id)) result[id] = null;
    if (!archived && values[id] !== undefined && values[id] !== "")
      result[id] = values[id];
  }
  return result;
}
