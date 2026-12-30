import { personData, type PersonData } from "@gemeinde/contracts/disclosure";
import { date, instant } from "@gemeinde/contracts/scalars";
import { keysOf } from "@gemeinde/foundation";
import { z } from "zod";
import { dateTime, formatDay, formatNumber } from "./date";

type Translate = (key: string) => string;
type Answer = PersonData["registrations"][number]["answers"][number];
type Value =
  string | number | boolean | null | readonly string[] | readonly Answer[];
type DisclosureEntry = { label: string; value: string }[];
type DisclosureSection = {
  key: keyof PersonData;
  title: string;
  entries: DisclosureEntry[];
};

/** The schema of a single value, without null and lists. */
function plain(schema: unknown): unknown {
  if (schema instanceof z.ZodNullable) return plain(schema.unwrap());
  if (schema instanceof z.ZodArray) return plain(schema.element);
  return schema;
}

function display(
  value: Value,
  field: string,
  schema: unknown,
  t: Translate,
): string {
  if (value === null) return "";
  if (typeof value === "boolean") return t(value ? "common.yes" : "common.no");
  if (typeof value === "number") return formatNumber(value);
  if (typeof value !== "string")
    return value
      .map((item) =>
        typeof item === "string"
          ? display(item, field, schema, t)
          : item.label + ": " + display(item.value, field, null, t),
      )
      .join(", ");
  const kind = plain(schema);
  if (kind === instant) return dateTime(value);
  if (kind === date) return formatDay(value);
  if (kind instanceof z.ZodEnum) return t(`disclosure.codes.${field}.${value}`);
  // Answers and earlier values are text, also when they are a day.
  return date.safeParse(value).success ? formatDay(value) : value;
}

/** Sections with everything that is stored, ready to read and print. */
export function disclosureSections(
  data: PersonData,
  t: Translate,
): DisclosureSection[] {
  return keysOf(personData.shape).map((key) => {
    const fields: Record<string, unknown> = personData.shape[key].element.shape;
    const rows: Record<string, Value>[] = data[key];
    return {
      key,
      title: t("disclosure.sections." + key),
      entries: rows.map((row) =>
        Object.keys(fields)
          .map((field) => ({
            label: t("disclosure.fields." + field),
            value: display(row[field] ?? null, field, fields[field], t),
          }))
          .filter(({ value }) => value),
      ),
    };
  });
}
