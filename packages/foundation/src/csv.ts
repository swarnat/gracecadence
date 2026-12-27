/** Quotes a cell; spreadsheets must not run its text as a formula. */
function csvCell(value: string) {
  const text = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(value)
    ? "'" + value
    : value;
  return '"' + text.replaceAll('"', '""') + '"';
}

/** Rows as CSV that German spreadsheets open directly. */
export function csvText(rows: readonly (readonly string[])[]) {
  return "\uFEFF" + rows.map((row) => row.map(csvCell).join(";")).join("\r\n");
}
