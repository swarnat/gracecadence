import { days, parishDay } from "@gemeinde/foundation";

/** The recent workload covers the accepted services of the last eight weeks. */
const recentWorkload = days(56);

/**
 * The periods whose accepted services count for a candidate: the last eight
 * weeks before `now`, and the parish month of the event. The month bounds are
 * padded by a day on each side, because parish days differ from UTC days;
 * `countWorkload` then counts by parish day.
 */
export function workloadWindow(eventStart: Date, now: Date) {
  const month = parishDay(eventStart).slice(0, 7);
  const monthStart = Date.parse(month + "-01T00:00:00.000Z");
  return {
    month,
    recent: { from: new Date(+now - recentWorkload), to: now },
    monthRange: {
      from: new Date(monthStart - days(1)),
      to: new Date(monthStart + days(32)),
    },
  };
}

type WorkloadWindow = ReturnType<typeof workloadWindow>;

/** An accepted service of a candidate. */
type AcceptedService = {
  personId: string;
  serviceId: string;
  startsAt: Date;
};

/** How busy a candidate is for one service, judged against the monthly limit. */
type Workload = {
  acceptedLastEightWeeks: number;
  aboveMonthlyLimit: boolean;
};

/**
 * Counts per person the accepted services of the last eight weeks, and the
 * services of `serviceId` in the event's month. A person whose month count
 * reaches the monthly limit is above it.
 */
export function countWorkload(
  accepted: readonly AcceptedService[],
  serviceId: string,
  window: WorkloadWindow,
) {
  const totals = new Map<string, { recent: number; month: number }>();
  for (const service of accepted) {
    const counts = totals.get(service.personId) ?? { recent: 0, month: 0 };
    const starts = service.startsAt;
    if (starts >= window.recent.from && starts < window.recent.to)
      counts.recent++;
    if (
      service.serviceId === serviceId &&
      parishDay(starts).startsWith(window.month)
    )
      counts.month++;
    totals.set(service.personId, counts);
  }
  return (personId: string, monthlyLimit: number | null): Workload => {
    const counts = totals.get(personId);
    return {
      acceptedLastEightWeeks: counts?.recent ?? 0,
      aboveMonthlyLimit:
        monthlyLimit !== null && (counts?.month ?? 0) >= monthlyLimit,
    };
  };
}
