import { formatDay, formatNumber } from "./date";
import type { EventField, FieldValue, FieldValues } from "./types";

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

export function displayValue(
  kind: EventField["kind"],
  value: FieldValue | undefined,
) {
  if (value === undefined) return "–";
  if (typeof value === "boolean") return value ? "Ja" : "Nein";
  if (typeof value === "number") return formatNumber(value);
  return kind === "DATE" ? formatDay(value) : value;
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
