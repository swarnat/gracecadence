import {
  reportsExportUsageCsvQuery,
  reportsGetUsageQuery,
  usageLists,
  type ReportFilter,
  type ReportsExportUsageCsvQuery,
  type ReportsGetUsageQuery,
  type UsageList,
  type UsageListKey,
  type UsageReport,
} from "@gemeinde/contracts/reports";
import {
  csvText,
  keysOf,
  parseInput,
  requireFound,
} from "@gemeinde/foundation";
import { monthOf, monthsBetween, type Month } from "../domain/months.js";
import { cell } from "./report.js";
import { visibleCampuses, type ReportActor } from "./visible-campuses.js";

/** A song or resource with one text per column, and how much it was used. */
export type Use = { id: string; texts: string[]; value: number };
/** Lists each record at most once per call. */
export type UsageSource = (month: Month, campusIds: string[]) => Promise<Use[]>;
/** Areas that are switched off have no source. */
export type UsageSources = Record<UsageListKey, UsageSource | null>;
export type UsagePort = {
  usage: UsageSources;
  campuses(): Promise<{ id: string; name: string }[]>;
};

const hundredths = (value: number) => Math.round(value * 100) / 100;

/** The used records, the most used first. */
async function rowsOf(
  source: UsageSource,
  months: string[],
  campusIds: string[],
): Promise<UsageList["rows"]> {
  const rows = new Map<string, UsageList["rows"][number]>();
  for (const [index, month] of months.entries())
    for (const { id, texts, value } of await source(
      monthOf(month),
      campusIds,
    )) {
      const row = rows.get(id) ?? {
        id,
        texts,
        months: months.map(() => 0),
        total: 0,
      };
      row.months[index] = hundredths(value);
      row.total = hundredths(row.total + value);
      rows.set(id, row);
    }
  return [...rows.values()].sort(
    (left, right) =>
      right.total - left.total ||
      (left.texts[0] ?? "").localeCompare(right.texts[0] ?? "", "de"),
  );
}

export async function buildUsage(
  filter: ReportFilter,
  actor: ReportActor,
  port: UsagePort,
  keys: UsageListKey[] = keysOf(usageLists),
): Promise<UsageReport> {
  const campusIds = visibleCampuses(
    actor,
    await port.campuses(),
    filter.campusId,
  ).flatMap(({ id }) => (id ? [id] : []));
  const months = monthsBetween(filter.from, filter.to);
  const lists: UsageList[] = [];
  for (const key of keys) {
    const source = port.usage[key];
    if (!source) continue;
    const { columns, ...list } = usageLists[key];
    lists.push({
      key,
      ...list,
      columns: [...columns],
      rows: await rowsOf(source, months, campusIds),
    });
  }
  return { months, lists };
}

export async function getUsageReport(
  query: ReportsGetUsageQuery,
  actor: ReportActor,
  port: UsagePort,
) {
  const { filter } = parseInput(reportsGetUsageQuery, query);
  return buildUsage(filter, actor, port);
}

export async function exportUsageCsv(
  query: ReportsExportUsageCsvQuery,
  actor: ReportActor,
  port: UsagePort,
) {
  const { list: key, filter } = parseInput(reportsExportUsageCsvQuery, query);
  const { months, lists } = await buildUsage(filter, actor, port, [key]);
  const { columns, unit, rows } = requireFound(lists[0]);
  return csvText([
    [...columns, unit, ...months],
    ...rows.map(({ texts, total, months: numbers }) => [
      ...texts,
      cell(total),
      ...numbers.map(cell),
    ]),
  ]);
}
