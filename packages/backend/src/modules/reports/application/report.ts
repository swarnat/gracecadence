import type { Permission } from "@gemeinde/contracts/access";
import {
  reportsExportCsvQuery,
  reportsGetQuery,
  type MetricSplit,
  type Report,
  type ReportFilter,
  type ReportMetric,
  type ReportsExportCsvQuery,
  type ReportsGetQuery,
} from "@gemeinde/contracts/reports";
import {
  csvText,
  parseInput,
  requireAllowed,
  type Principal,
} from "@gemeinde/foundation";
import { monthsBetween, shiftMonth } from "../domain/months.js";
import { countedMetrics, type CountingPort } from "./counted-metrics.js";
import { factMetrics } from "./fact-metrics.js";
import type { ReportFrame } from "./parts.js";
import type { FactSource } from "./sources.js";
import { withoutUnusedCampuses } from "./used-campuses.js";

export type ReportActor = Principal<Permission, { campusId: string | null }>;
type Campus = ReportFrame["campuses"][number];

type ReportPort = CountingPort & {
  facts: FactSource[];
  /** All campuses by name; archived ones keep their numbers. */
  campuses(): Promise<{ id: string; name: string; archived: boolean }[]>;
  partNames(split: MetricSplit): Promise<ReadonlyMap<string, string>>;
};

const readReports = "report.read" satisfies Permission;
const noCampus: Campus = { id: null, name: "Ohne Standort" };
const units = { COUNT: "Anzahl", EURO: "Euro" } satisfies Record<
  ReportMetric["unit"],
  string
>;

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
  const months = monthsBetween(filter.from, filter.to);
  const frame: ReportFrame = {
    months,
    yearBefore: months.map((month) => shiftMonth(month, -12)),
    campuses,
    names: {
      EVENT_GROUP: await port.partNames("EVENT_GROUP"),
      GROUP_TYPE: await port.partNames("GROUP_TYPE"),
      STATUS: await port.partNames("STATUS"),
    },
  };
  const report: Report = {
    months,
    campuses,
    metrics: [
      ...(await factMetrics(frame, port)),
      ...(await countedMetrics(frame, port)),
    ],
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
      "Einheit",
      ...columns,
      "Gesamt",
      "Vorjahr",
      "Durchschnitt",
      "Erfasst",
      ...report.months,
      "Stand",
      "Zählregel",
    ],
    ...report.metrics.flatMap((metric) => [
      [
        metric.label,
        "",
        units[metric.unit],
        ...metric.campuses.map(cell),
        cell(metric.total),
        cell(metric.previous),
        cell(metric.average),
        metric.recorded
          ? `${String(metric.recorded.count)} von ${String(metric.recorded.expected)}`
          : "",
        ...metric.months.map(cell),
        metric.provisional ? "vorläufig" : "abgeschlossen",
        metric.rule,
      ],
      ...metric.parts.map(({ name, value }) => [
        metric.label,
        name,
        units[metric.unit],
        ...columns.map(() => ""),
        cell(value),
        "",
        "",
        "",
        ...report.months.map(() => ""),
        "",
        "",
      ]),
    ]),
  ]);
}
