import type { Permission } from "@gemeinde/contracts/access";
import {
  metrics,
  metricSources,
  reportsExportCsvQuery,
  reportsGetQuery,
  sectionOfSource,
  type MetricKey,
  type MetricSourceKey,
  type MetricSplit,
  type Report,
  type ReportFilter,
  type ReportMetric,
  type ReportsExportCsvQuery,
  type ReportsGetQuery,
} from "@gemeinde/contracts/reports";
import {
  csvText,
  keysOf,
  parseInput,
  requireAllowed,
  type Principal,
} from "@gemeinde/foundation";
import { countsNow } from "../domain/closing.js";
import { monthOf, monthsBetween, shiftMonth } from "../domain/months.js";
import type { MonthCounts } from "./close-months.js";
import type { Count, MetricSources } from "./sources.js";
import { withoutUnusedCampuses } from "./used-campuses.js";

export type ReportActor = Principal<Permission, { campusId: string | null }>;
type Campus = { id: string | null; name: string };

type ReportPort = {
  today(): string;
  sources: MetricSources;
  /** All campuses by name; archived ones keep their numbers. */
  campuses(): Promise<{ id: string; name: string; archived: boolean }[]>;
  partNames(split: MetricSplit): Promise<ReadonlyMap<string, string>>;
  /** The stored numbers of the closed ones among the months. */
  closed(
    months: string[],
  ): Promise<{ month: string; source: MetricSourceKey; counts: MonthCounts }[]>;
};

const readReports = "report.read" satisfies Permission;
const noCampus: Campus = { id: null, name: "Ohne Standort" };
/** Names records that lack what a number is split by. */
const noPart = "Ohne Angabe";

/** The columns somebody may see, or the one they chose. */
function visibleCampuses(
  actor: ReportActor,
  all: Campus[],
  campusId?: string,
): Campus[] {
  const mayRead = ({ id }: Campus) =>
    actor.allows(readReports, { campusId: id });
  if (campusId) requireAllowed(actor.allows(readReports, { campusId }));
  const campuses = [...all, noCampus].filter(mayRead);
  requireAllowed(campuses.length > 0);
  return campusId ? campuses.filter(({ id }) => id === campusId) : campuses;
}

/** What one source tells about a month; null when nobody knows it. */
type Told = { counts: MonthCounts | null; provisional: boolean };

async function loadMonths(port: ReportPort, months: string[]) {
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

const sum = (counts: readonly { value: number }[]) =>
  counts.reduce((total, { value }) => total + value, 0);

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
  campuses: Campus[];
  /** The counts of each month for the visible campuses. */
  load: (months: string[]) => (Count[] | null)[];
};

function partsOf(
  counts: Count[],
  names: ReadonlyMap<string, string>,
): ReportMetric["parts"] {
  const parts = new Map<string, number>();
  for (const { partId, value } of counts) {
    const name = (partId && names.get(partId)) ?? noPart;
    parts.set(name, (parts.get(name) ?? 0) + value);
  }
  return [...parts]
    .map(([name, value]) => ({ name, value }))
    .sort((left, right) => left.name.localeCompare(right.name, "de"));
}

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

async function buildReport(
  filter: ReportFilter,
  actor: ReportActor,
  port: ReportPort,
): Promise<Report> {
  const all = await port.campuses();
  const campuses = visibleCampuses(
    actor,
    all.map(({ id, name }) => ({ id, name })),
    filter.campusId,
  );
  const visible = new Set(campuses.map(({ id }) => id));
  const months = monthsBetween(filter.from, filter.to);
  const yearBefore = months.map((month) => shiftMonth(month, -12));
  const told = await loadMonths(port, [...months, ...yearBefore]);
  const names = {
    EVENT_GROUP: await port.partNames("EVENT_GROUP"),
    GROUP_TYPE: await port.partNames("GROUP_TYPE"),
    STATUS: await port.partNames("STATUS"),
  } satisfies Record<MetricSplit, ReadonlyMap<string, string>>;
  const report: Report = {
    months,
    campuses,
    metrics: keysOf(metrics).map((key) => {
      const metric = metrics[key];
      const row: Row = {
        key,
        campuses,
        load: (wanted) =>
          wanted.map((month) => {
            const { counts } = told(month, metric.source);
            return (
              counts &&
              (counts[key] ?? []).filter(({ campusId }) =>
                visible.has(campusId),
              )
            );
          }),
      };
      const { counted, ...numbers } = numbersOf(row, months);
      return {
        key,
        section: sectionOfSource[metric.source],
        label: metric.label,
        rule: metric.rule,
        provisional: months.some(
          (month) => told(month, metric.source).provisional,
        ),
        previous: numbersOf(row, yearBefore).total,
        ...numbers,
        parts: "split" in metric ? partsOf(counted, names[metric.split]) : [],
      };
    }),
  };
  return withoutUnusedCampuses(
    report,
    new Set(all.flatMap(({ id, archived }) => (archived ? [id] : []))),
  );
}

export async function getReport(
  query: ReportsGetQuery,
  actor: ReportActor,
  port: ReportPort,
) {
  const { filter } = parseInput(reportsGetQuery, query);
  return buildReport(filter, actor, port);
}

/** Numbers for German spreadsheets; unknown ones stay empty. */
const cell = (value: number | null) =>
  value === null ? "" : String(value).replace(".", ",");

export async function exportReportCsv(
  query: ReportsExportCsvQuery,
  actor: ReportActor,
  port: ReportPort,
) {
  const { filter } = parseInput(reportsExportCsvQuery, query);
  const report = await buildReport(filter, actor, port);
  const columns = report.campuses.map(({ name }) => name);
  return csvText([
    [
      "Kennzahl",
      "Teil",
      ...columns,
      "Gesamt",
      "Vorjahr",
      ...report.months,
      "Stand",
      "Zählregel",
    ],
    ...report.metrics.flatMap((metric) => [
      [
        metric.label,
        "",
        ...metric.campuses.map(cell),
        cell(metric.total),
        cell(metric.previous),
        ...metric.months.map(cell),
        metric.provisional ? "vorläufig" : "abgeschlossen",
        metric.rule,
      ],
      ...metric.parts.map(({ name, value }) => [
        metric.label,
        name,
        ...columns.map(() => ""),
        cell(value),
        "",
        ...report.months.map(() => ""),
        "",
        "",
      ]),
    ]),
  ]);
}
