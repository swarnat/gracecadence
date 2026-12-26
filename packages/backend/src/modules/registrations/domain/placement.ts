type WaitingBundle = {
  id: string;
  /** Places the bundle needs; 0 if all its people already have one. */
  size: number;
};

/**
 * The bundles that get places now. They are served in the given order and
 * never split. With `strictOrder` nobody overtakes a bundle that does not fit.
 */
export function placeBundles(
  waiting: readonly WaitingBundle[],
  freePlaces: number,
  strictOrder: boolean,
): Set<string> {
  const placed = new Set<string>();
  let free = Math.max(0, freePlaces);
  for (const { id, size } of waiting) {
    if (size <= free) {
      placed.add(id);
      free -= size;
    } else if (strictOrder) break;
  }
  return placed;
}
