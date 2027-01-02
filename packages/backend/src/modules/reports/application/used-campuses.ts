import type { Report } from "@gemeinde/contracts/reports";

/** Leaves out the columns of archived campuses that have no number. */
export function withoutUnusedCampuses(
  report: Report,
  archived: ReadonlySet<string>,
): Report {
  const used = report.campuses.map(
    ({ id }, index) =>
      !id ||
      !archived.has(id) ||
      report.metrics.some(({ campuses }) => campuses[index]),
  );
  const keep = <T>(columns: T[]) => columns.filter((_, index) => used[index]);
  return {
    ...report,
    campuses: keep(report.campuses),
    metrics: report.metrics.map((metric) => ({
      ...metric,
      campuses: keep(metric.campuses),
    })),
  };
}
