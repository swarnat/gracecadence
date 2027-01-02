import { days } from "@gemeinde/foundation";

/** `validTo` is the first day without the membership. */
type Period = {
  personId: string;
  groupId: string;
  validFrom: Date;
  validTo: Date | null;
};

const covers = (day: number) => (period: Period) =>
  +period.validFrom <= day && (!period.validTo || +period.validTo > day);

/**
 * The periods with which somebody joins or leaves a group between two days,
 * both included. A change of the role ends one period and begins the next on
 * the same day, which is neither. `periods` holds all periods of the groups.
 */
export function turnover<T extends Period>(
  periods: readonly T[],
  first: Date,
  last: Date,
) {
  const byMember = new Map<string, T[]>();
  const periodsOf = ({ personId, groupId }: T) => {
    const member = personId + groupId;
    const known = byMember.get(member) ?? [];
    byMember.set(member, known);
    return known;
  };
  for (const period of periods) periodsOf(period).push(period);
  const isMember = (period: T, day: number) =>
    periodsOf(period).some(covers(day));
  const within = (day: number) => day >= +first && day <= +last;
  return {
    joined: periods.filter(
      (period) =>
        within(+period.validFrom) &&
        !isMember(period, +period.validFrom - days(1)),
    ),
    left: periods.filter(
      (period) =>
        period.validTo &&
        within(+period.validTo - days(1)) &&
        !isMember(period, +period.validTo),
    ),
  };
}
