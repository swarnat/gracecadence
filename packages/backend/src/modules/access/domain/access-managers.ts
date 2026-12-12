import { UseCaseError } from "@gemeinde/foundation";

export const lastAccessManagerMessage =
  "Mindestens eine Person muss die globale Rechteverwaltung behalten.";

/**
 * Days on which global access management must stay covered: today and every
 * later day a change takes effect on. ISO dates compare as strings.
 */
export function accessManagerDates(today: string, dates: readonly string[]) {
  return [...new Set([today, ...dates.filter((date) => date > today)])];
}

/**
 * Runs a change and rejects it with `conflict` if it removes the last person
 * with global access management on a day that had one before.
 */
export async function preserveAccessManagers<T>(rule: {
  today: string;
  dates: readonly string[];
  hasManager: (date: string) => Promise<boolean>;
  work: () => Promise<T>;
}): Promise<T> {
  const covered: string[] = [];
  for (const date of accessManagerDates(rule.today, rule.dates))
    if (await rule.hasManager(date)) covered.push(date);
  const result = await rule.work();
  for (const date of covered)
    if (!(await rule.hasManager(date)))
      throw UseCaseError.conflict(lastAccessManagerMessage);
  return result;
}
