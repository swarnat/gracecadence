export type TemplateFields = Record<string, string | null | undefined>;

const placeholder = /\{\{\{?\s*([a-zA-Z]+)\s*\}\}\}?/g;

export function fillTemplate(template: string, fields: TemplateFields) {
  return template.replace(placeholder, (_, field: string) =>
    Object.hasOwn(fields, field) ? (fields[field] ?? "") : "",
  );
}

/** Placeholders that stay empty, each once in the order they appear. */
export function missingFields(templates: string[], fields: TemplateFields) {
  const names = templates.flatMap((template) =>
    [...template.matchAll(placeholder)].map(([, field = ""]) => field),
  );
  return [...new Set(names)].filter(
    (field) => !Object.hasOwn(fields, field) || !fields[field],
  );
}
