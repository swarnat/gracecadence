import {
  closeMonths,
  exportReportCsv,
  exportReportPdf,
  exportUsageCsv,
  getReport,
  getUsageReport,
  type Count,
  type FactSource,
  type MetricSources,
  type MonthCounts,
  type PrintedReport,
  type ReportActor,
  type UsageSources,
} from "@gemeinde/backend/reports";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import {
  metrics,
  metricSources,
  type MetricKey,
  type MetricSourceKey,
  type MetricSplit,
  type ReportsExportCsvQuery,
  type ReportsExportPdfQuery,
  type ReportsExportUsageCsvQuery,
  type ReportsGetQuery,
  type ReportsGetUsageQuery,
} from "@gemeinde/contracts/reports";
import { keysOf, parishTimeZone, systemClock } from "@gemeinde/foundation";
import type { MetricValue, Prisma } from "@prisma/client";
import { printReport } from "./report-pdf";

type Tx = Prisma.TransactionClient;
type ReportDatabase = {
  readOwned<T>(owner: "reports", work: (tx: Tx) => Promise<T>): Promise<T>;
  writeOwned<T>(
    owner: "reports",
    actorId: string | null,
    work: (tx: Tx) => Promise<T>,
  ): Promise<T>;
};
/** What the composition root wires in for the reports. */
type ReportPorts = {
  principal(actor: AccountActor): ReportActor;
  sources: MetricSources;
  facts: FactSource[];
  usage: UsageSources;
  /** Stored days; the database keeps them as midnight in UTC. */
  days: {
    today(): string;
    read(value: Date): string;
    write(day: string): Date;
  };
};

const printDate = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "long",
  timeZone: parishTimeZone,
});

const partColumns = {
  EVENT_GROUP: "eventGroupId",
  GROUP_TYPE: "groupTypeId",
  STATUS: "statusId",
} as const satisfies Record<MetricSplit, keyof MetricValue>;

const splitOf = (key: MetricKey): MetricSplit | undefined => {
  const metric = metrics[key];
  return "split" in metric ? metric.split : undefined;
};
const metricOf = (key: string) =>
  keysOf(metrics).find((known) => known === key);

/** The stored values by metric; those of abolished metrics are left out. */
function countsOf(values: MetricValue[]) {
  const counts: MonthCounts = {};
  for (const row of values) {
    const key = metricOf(row.metric);
    if (!key) continue;
    const split = splitOf(key);
    (counts[key] ??= []).push({
      campusId: row.campusId,
      partId: split && row[partColumns[split]],
      value: row.value,
    });
  }
  return counts;
}

const rowOf = (closingId: string, metric: MetricKey, count: Count) => {
  const split = splitOf(metric);
  return {
    closingId,
    metric,
    campusId: count.campusId,
    value: count.value,
    ...(split && { [partColumns[split]]: count.partId ?? null }),
  };
};

const byName = { orderBy: { name: "asc" } } as const;
const named = { select: { id: true, name: true }, ...byName } as const;

/** The records that the parts of a metric stand for. */
const partRecords = {
  EVENT_GROUP: (tx: Tx) => tx.eventGroup.findMany(named),
  GROUP_TYPE: (tx: Tx) => tx.groupType.findMany(named),
  STATUS: (tx: Tx) => tx.personStatus.findMany(named),
} satisfies Record<MetricSplit, unknown>;

const printer = (db: ReportDatabase) => async (printed: PrintedReport) => {
  const { name } = await db.readOwned("reports", (tx) =>
    tx.settings.findFirstOrThrow({ select: { name: true } }),
  );
  return printReport(printed, {
    parish: name,
    date: printDate.format(systemClock.now()),
  });
};

export function createReportUseCases(db: ReportDatabase, ports: ReportPorts) {
  const firstDay = (month: string) => ports.days.write(month + "-01");
  const monthName = (day: Date) => ports.days.read(day).slice(0, 7);
  const port = {
    today: () => ports.days.today(),
    sources: ports.sources,
    facts: ports.facts,
    usage: ports.usage,
    campuses: async () => {
      const rows = await db.readOwned("reports", (tx) =>
        tx.campus.findMany({
          select: { ...named.select, archivedAt: true },
          ...byName,
        }),
      );
      return rows.map(({ archivedAt, ...campus }) => ({
        ...campus,
        archived: archivedAt !== null,
      }));
    },
    partNames: async (split: MetricSplit) =>
      new Map(
        (await db.readOwned("reports", partRecords[split])).map(
          ({ id, name }) => [id, name],
        ),
      ),
    async closed(months: string[]) {
      const rows = await db.readOwned("reports", (tx) =>
        tx.metricClosing.findMany({
          where: { month: { in: months.map(firstDay) } },
          include: { values: true },
        }),
      );
      return rows.flatMap(({ month, source, values }) => {
        const known = keysOf(metricSources).find((key) => key === source);
        return known
          ? [
              {
                month: monthName(month),
                source: known,
                counts: countsOf(values),
              },
            ]
          : [];
      });
    },
    print: printer(db),
    async closedMonths(source: MetricSourceKey) {
      const rows = await db.readOwned("reports", (tx) =>
        tx.metricClosing.findMany({
          where: { source },
          select: { month: true },
        }),
      );
      return rows.map(({ month }) => monthName(month));
    },
    close: (month: string, source: MetricSourceKey, counts: MonthCounts) =>
      db.writeOwned("reports", null, async (tx) => {
        const { id } = await tx.metricClosing.create({
          data: { month: firstDay(month), source },
        });
        for (const metric of keysOf(counts))
          for (const count of counts[metric] ?? [])
            await tx.metricValue.create({ data: rowOf(id, metric, count) });
      }),
  };
  return {
    get: (actor: AccountActor, query: ReportsGetQuery) =>
      getReport(query, ports.principal(actor), port),
    exportCsv: (actor: AccountActor, query: ReportsExportCsvQuery) =>
      exportReportCsv(query, ports.principal(actor), port),
    exportPdf: (actor: AccountActor, query: ReportsExportPdfQuery) =>
      exportReportPdf(query, ports.principal(actor), port),
    getUsage: (actor: AccountActor, query: ReportsGetUsageQuery) =>
      getUsageReport(query, ports.principal(actor), port),
    exportUsageCsv: (actor: AccountActor, query: ReportsExportUsageCsvQuery) =>
      exportUsageCsv(query, ports.principal(actor), port),
    close: () => closeMonths(port),
  };
}
export type ReportUseCases = ReturnType<typeof createReportUseCases>;
