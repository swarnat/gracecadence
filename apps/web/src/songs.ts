/**
 * Comparison key for song tags: Unicode-normalised, trimmed, single spaces,
 * lower case. Mirrors songTagKey in the songs backend module, which the web
 * cannot import; keep both in sync until the rule moves to @gemeinde/contracts.
 */
export function songTagKey(name: string) {
  return name
    .normalize("NFC")
    .trim()
    .replace(/\s+/gu, " ")
    .toLocaleLowerCase("de");
}
