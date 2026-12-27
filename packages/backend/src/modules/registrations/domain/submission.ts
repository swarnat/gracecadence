import type { FormValues } from "@gemeinde/foundation";

type Entry = { personId: string; roleId: string; values: FormValues };

/** Entries as comparable text; blank answers count as missing. */
function fingerprint(entries: readonly Entry[]) {
  return entries
    .map(({ personId, roleId, values }) =>
      JSON.stringify([
        personId,
        roleId,
        ...Object.entries(values)
          .map(([field, value]): [string, FormValues[string]] => [
            field,
            typeof value === "string" ? value.trim() : value,
          ])
          .filter(([, value]) => value !== "")
          .sort(([a], [b]) => (a < b ? -1 : 1)),
      ]),
    )
    .sort()
    .join();
}

/** Whether both hold the same data; the order of keys does not matter. */
export function sameContent(a: unknown, b: unknown) {
  const text = (content: unknown) =>
    JSON.stringify(content, (_key, value: unknown) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(
            Object.entries(value).sort(([x], [y]) => (x < y ? -1 : 1)),
          )
        : value,
    );
  return text(a) === text(b);
}

/** Whether both name the same people, roles and answers in any order. */
export function sameEntries(a: readonly Entry[], b: readonly Entry[]) {
  return fingerprint(a) === fingerprint(b);
}
