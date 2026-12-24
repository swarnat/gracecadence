/**
 * The day from which an edit of a listed membership should apply: usually
 * today, but not before the membership starts and not after the day the list
 * shows. Otherwise saving would leave the listed membership unchanged.
 */
export function effectiveDay(
  today: string,
  { validFrom, shownOn }: { validFrom?: string; shownOn?: string },
) {
  if (shownOn && shownOn < today) return shownOn;
  return validFrom && validFrom > today ? validFrom : today;
}
