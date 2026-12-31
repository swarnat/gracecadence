import { days, parishDay } from "@gemeinde/foundation";

type Rhythm = "IMMEDIATE" | "DAILY" | "WEEKLY" | "NEVER";

/** Older news are not mailed any more, for example after "never" ends. */
export const mailWindow = days(8);
/** Older notifications disappear. */
export const retention = days(90);

const monday = 1;
const weekday = (now: Date) =>
  new Date(parishDay(now) + "T00:00:00Z").getUTCDay();

/**
 * Whether the digest of today covers a category with this rhythm. An immediate
 * mail that never went out is made up for.
 */
export const isDigestDue = (rhythm: Rhythm | null, now: Date) =>
  rhythm === "IMMEDIATE" ||
  rhythm === "DAILY" ||
  (rhythm === "WEEKLY" && weekday(now) === monday);
