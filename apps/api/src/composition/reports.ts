import type {
  FactSource,
  MetricSources,
  UsageSources,
} from "@gemeinde/backend/reports";
import {
  reportsExportCsvQuery,
  reportsExportPdfQuery,
  reportsExportUsageCsvQuery,
  reportsGetQuery,
  reportsGetUsageQuery,
} from "@gemeinde/contracts/reports";
import type { Provider } from "@nestjs/common";
import { principal } from "../access";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createReportUseCases,
  type ReportUseCases,
} from "../infrastructure/reports/reports";
import { Mail } from "../mail";
import { dateLabel, dateObject, dayOf } from "../primitives";
import { recordProvider } from "./record-provider";
import { FACT_SOURCES, METRIC_SOURCES, USAGE_SOURCES } from "./tokens";

const SOURCES = Symbol("all metric sources");
const FACTS = Symbol("all fact sources");
const USAGE = Symbol("all usage sources");
const REPORT_USE_CASES = Symbol("report use cases");
export const REPORT_OPERATIONS = Symbol("report operations");

const reportOperations = ({ reports }: { reports: ReportUseCases }) => ({
  queries: [
    operation(reportsGetQuery, reports.get),
    operation(reportsExportCsvQuery, reports.exportCsv),
    operation(reportsExportPdfQuery, reports.exportPdf),
    operation(reportsGetUsageQuery, reports.getUsage),
    operation(reportsExportUsageCsvQuery, reports.exportUsageCsv),
  ],
});
export type ReportOperations = ReturnType<typeof reportOperations>;

export const reportProviders: Provider[] = [
  recordProvider<MetricSources, MetricSources>(
    SOURCES,
    METRIC_SOURCES,
    (sources) => sources,
  ),
  recordProvider<UsageSources, UsageSources>(
    USAGE,
    USAGE_SOURCES,
    (sources) => sources,
  ),
  {
    provide: FACTS,
    inject: Object.values(FACT_SOURCES),
    useFactory: (...facts: FactSource[]) => facts,
  },
  {
    provide: REPORT_USE_CASES,
    inject: [Database, SOURCES, FACTS, USAGE],
    useFactory: (
      db: Database,
      sources: MetricSources,
      facts: FactSource[],
      usage: UsageSources,
    ) =>
      createReportUseCases(db, {
        principal,
        sources,
        facts,
        usage,
        days: { today: () => dayOf(), read: dateLabel, write: dateObject },
      }),
  },
  {
    provide: Symbol("report jobs"),
    inject: [REPORT_USE_CASES, Mail],
    useFactory: (reports: ReportUseCases, mail: Mail) => ({
      onApplicationBootstrap: () => mail.metricClosing(reports.close),
    }),
  },
  recordProvider(
    REPORT_OPERATIONS,
    { reports: REPORT_USE_CASES },
    reportOperations,
  ),
];
