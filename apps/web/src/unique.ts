type Named = { id: string; name: string };

/** Every entry once, by name. */
export const uniqueNamed = (entries: readonly (Named | null)[]): Named[] =>
  [
    ...new Map(
      entries.flatMap((entry) => (entry ? [[entry.id, entry] as const] : [])),
    ).values(),
  ].sort((a, b) => a.name.localeCompare(b.name, "de"));
