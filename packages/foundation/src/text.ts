/**
 * Database filter for a text in upper or lower case. The database compares
 * with a pattern, so its wildcards are escaped; "a_b" must not find "a.b".
 */
export const sameText = (value: string) =>
  ({
    equals: value.replaceAll(/[\\_%]/gu, String.raw`\$&`),
    mode: "insensitive",
  }) as const;
