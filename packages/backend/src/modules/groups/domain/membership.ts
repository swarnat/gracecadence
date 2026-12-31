import { assertPeriod } from "@gemeinde/foundation";

export type MemberPeriod = {
  id: string;
  validFrom: Date;
  validTo: Date | null;
  roleId: string;
  state: "ACTIVE" | "PENDING" | "LEFT";
};
const date = (value: string) => new Date(value + "T00:00:00.000Z");

export function planMembershipPeriod(
  versions: MemberPeriod[],
  validFrom: Date,
  requestedEnd: Date | null,
) {
  const next = versions.find((version) => version.validFrom > validFrom);
  const validTo =
    next && (!requestedEnd || next.validFrom < requestedEnd)
      ? next.validFrom
      : requestedEnd;
  const current = versions.find(
    (version) =>
      version.validFrom <= validFrom &&
      (!version.validTo || version.validTo > validFrom),
  );
  return {
    validTo,
    current,
    replace: current !== undefined && +current.validFrom === +validFrom,
  };
}

export function membershipDates(from: string, to?: string | null) {
  const validFrom = date(from);
  const requestedEnd = to ? date(to) : null;
  if (requestedEnd) assertPeriod(validFrom, requestedEnd);
  return { validFrom, requestedEnd };
}

/** The state on a day; without a membership it counts as left. */
export const stateOn = (
  periods: MemberPeriod[],
  day: Date,
): MemberPeriod["state"] =>
  periods.find(
    ({ validFrom, validTo }) => validFrom <= day && (!validTo || validTo > day),
  )?.state ?? "LEFT";

type Interval = { validFrom: Date; validTo: Date | null };

export function unoccupied(versions: Interval[], original: Interval) {
  const pieces: { from: Date; to: Date | null }[] = [];
  let start = original.validFrom;
  for (const other of versions) {
    if (other.validTo && other.validTo <= start) continue;
    if (original.validTo && other.validFrom >= original.validTo) break;
    if (other.validFrom > start)
      pieces.push({ from: start, to: other.validFrom });
    if (!other.validTo) return pieces;
    start = other.validTo;
    if (original.validTo && start >= original.validTo) return pieces;
  }
  pieces.push({ from: start, to: original.validTo });
  return pieces;
}
