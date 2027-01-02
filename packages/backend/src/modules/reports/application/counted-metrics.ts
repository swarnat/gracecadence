import {
  metrics,
  metricSources,
  sectionOfSource,
  type MetricKey,
  type MetricSourceKey,
  type ReportMetric,
} from "@gemeinde/contracts/reports";
import { keysOf } from "@gemeinde/foundation";
import { countsNow } from "../domain/closing.js";
import { monthOf } from "../domain/months.js";
import type { MonthCounts } from "./close-months.js";
import { partsOf, sum, type ReportFrame } from "./parts.js";
import type { Count, MetricSources } from "./sources.js";

export type CountingPort = {
  today(): string;
  sources: MetricSources;
  /** The stored numbers of the closed ones among the months. */
  closed(
    months: string[],
  ): Promise<{ month: string; source: MetricSourceKey; counts: MonthCounts }[]>;
};

/** What one source tells about a month; null when nobody knows it. */
type Told = { counts: MonthCounts | null; provisional: boolean };

async function loadMonths(port: CountingPort, months: string[]) {
  const today = port.today();
  const closed = new Map(
    (await port.closed(months)).map(({ month, source, counts }) => [
      month + source,
      counts,
    ]),
  );
  const told = new Map<string, Told>();
  for (const month of months)
    for (const source of keysOf(metricSources)) {
      const stored = closed.get(month + source);
      const counted =
        stored ??
        (countsNow(metricSources[source], month, today)
          ? await port.sources[source](monthOf(month))
          : null);
      told.set(month + source, { counts: counted, provisional: !stored });
    }
  return (month: string, source: MetricSourceKey): Told =>
    told.get(month + source) ?? { counts: null, provisional: true };
}

/**
 * One number for several months. What happened adds up; of what exists, only
 * the last month counts. A single unknown month makes a sum unknown, because
 * a smaller sum would look complete.
 */
function overMonths(values: (number | null)[], adds: boolean) {
  if (!adds) return values.at(-1) ?? null;
  return values.includes(null)
    ? null
    : sum(values.map((value) => ({ value: value ?? 0 })));
}

type Row = {
  key: MetricKey;
  campuses: ReportFrame["campuses"];
  /** The counts of each month for the visible campuses. */
  load: (months: string[]) => (Count[] | null)[];
};

function numbersOf({ key, campuses, load }: Row, months: string[]) {
  const adds = metricSources[metrics[key].source] === "FLOW";
  const counts = load(months);
  const inMonths = (matches: (count: Count) => boolean) =>
    counts.map((month) => month && sum(month.filter(matches)));
  const all = inMonths(() => true);
  return {
    total: overMonths(all, adds),
    months: all,
    campuses: campuses.map(({ id }) =>
      overMonths(
        inMonths(({ campusId }) => campusId === id),
        adds,
      ),
    ),
    counted: (adds ? counts : counts.slice(-1)).flatMap((month) => month ?? []),
  };
}

/** The numbers of the catalogue, counted from records or stored before. */
export async function countedMetrics(
  { months, yearBefore, campuses, names }: ReportFrame,
  port: CountingPort,
) {
  const visible = new Set(campuses.map(({ id }) => id));
  const told = await loadMonths(port, [...months, ...yearBefore]);
  return keysOf(metrics).map((key): ReportMetric => {
    const metric = metrics[key];
    const row: Row = {
      key,
      campuses,
      load: (wanted) =>
        wanted.map((month) => {
          const { counts } = told(month, metric.source);
          return (
            counts &&
            (counts[key] ?? []).filter(({ campusId }) => visible.has(campusId))
          );
        }),
    };
    const { counted, ...numbers } = numbersOf(row, months);
    return {
      key,
      section: sectionOfSource[metric.source],
      label: metric.label,
      rule: metric.rule,
      unit: "COUNT",
      provisional: months.some(
        (month) => told(month, metric.source).provisional,
      ),
      average: null,
      recorded: null,
      previous: numbersOf(row, yearBefore).total,
      ...numbers,
      parts: "split" in metric ? partsOf(counted, names[metric.split]) : [],
    };
  });
}
