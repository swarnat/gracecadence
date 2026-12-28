import { keysOf } from "@gemeinde/foundation";
import { formatDay, formatNumber } from "./date";
import { i18n } from "./i18n";
import { events } from "./messages/events";
import type { EventField, FieldValue, FieldValues, FormField } from "./types";

/** A field in the editor, where the options are lines of a text. */
export type FieldDraft<Field extends FormField = FormField> = Omit<
  Field,
  "options" | "defaultValue"
> & {
  optionText: string;
  /** The default value by the id of the field, as the inputs need it. */
  defaults: FieldValues;
};
export type DisplayField = Pick<EventField, "id" | "label" | "kind"> & {
  value: FieldValue;
  archived?: boolean;
};

/** Field kinds in the order of the type editor; labels live in messages/events.ts. */
export const fieldKinds = keysOf(events.kinds);

export function fieldDraft<Field extends FormField>({
  options,
  defaultValue,
  ...field
}: Field): FieldDraft<Field> {
  return {
    ...field,
    optionText: options.join("\n"),
    defaults: defaultValue === undefined ? {} : { [field.id]: defaultValue },
  };
}

/** The options of a draft, one per line. */
export const draftOptions = ({
  kind,
  optionText,
}: Pick<FieldDraft, "kind" | "optionText">) =>
  kind === "CHOICE"
    ? optionText
        .split(/\r?\n/)
        .map((option) => option.trim())
        .filter(Boolean)
    : [];

export function fieldDefinition<Draft extends FieldDraft>({
  optionText,
  defaults,
  ...field
}: Draft) {
  const entered = defaults[field.id];
  const value = typeof entered === "string" ? entered.trim() : entered;
  return {
    ...field,
    options: draftOptions({ kind: field.kind, optionText }),
    ...(value === undefined || value === "" ? {} : { defaultValue: value }),
  };
}

/** What every new field starts with. */
export function blankField(): FieldDraft {
  return {
    id: crypto.randomUUID(),
    label: "",
    kind: "TEXT",
    required: false,
    archived: false,
    optionText: "",
    defaults: {},
  };
}

/** What a new form starts with. */
export const defaultValues = (fields: FormField[]): FieldValues =>
  Object.fromEntries(
    fields.flatMap(({ id, archived, defaultValue }) =>
      archived || defaultValue === undefined ? [] : [[id, defaultValue]],
    ),
  );

export function displayValue(
  kind: EventField["kind"],
  value: FieldValue | undefined,
) {
  if (value === undefined) return "–";
  if (typeof value === "boolean")
    return i18n.global.t(value ? "common.yes" : "common.no");
  if (typeof value === "number") return formatNumber(value);
  return kind === "DATE" ? formatDay(value) : value;
}

export function displayFields(
  fields: FormField[],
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
  fields: FormField[],
  values: FieldValues,
  clear: string[] = [],
): Record<string, FieldValue | null> {
  const result: Record<string, FieldValue | null> = {};
  for (const { id, archived } of fields) {
    if (archived && clear.includes(id)) result[id] = null;
    if (!archived && values[id] !== undefined && values[id] !== "")
      result[id] = values[id];
  }
  return result;
}
