/** The rows to load for one page: one more than shown, to detect a next page. */
export function pageWindow(offset: number, size: number) {
  return { offset, limit: size + 1 };
}

/** Cuts the extra row from `pageWindow` off and reports whether more follow. */
export function slicePage<T>(rows: readonly T[], size: number) {
  return { items: rows.slice(0, size), hasMore: rows.length > size };
}
