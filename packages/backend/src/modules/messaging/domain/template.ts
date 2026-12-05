export function fillTemplate(
  template: string,
  fields: Record<string, string | null | undefined>,
) {
  return template.replace(
    /\{\{\{?\s*([a-zA-Z]+)\s*\}\}\}?/g,
    (_, field: string) =>
      Object.hasOwn(fields, field) ? (fields[field] ?? "") : "",
  );
}
