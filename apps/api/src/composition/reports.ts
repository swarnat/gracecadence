import type { MetricSources } from "@gemeinde/backend/reports";
import {
  reportsExportCsvQuery,
  reportsGetQuery,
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
import { METRIC_SOURCES } from "./tokens";

const SOURCES = Symbol("all metric sources");
const REPORT_USE_CASES = Symbol("report use cases");
export const REPORT_OPERATIONS = Symbol("report operations");

const reportOperations = ({ reports }: { reports: ReportUseCases }) => ({
  queries: [
    operation(reportsGetQuery, reports.get),
    operation(reportsExportCsvQuery, reports.exportCsv),
  ],
});
export type ReportOperations = ReturnType<typeof reportOperations>;

export const reportProviders: Provider[] = [
  recordProvider<MetricSources, MetricSources>(
    SOURCES,
    METRIC_SOURCES,
    (sources) => sources,
  ),
  {
    provide: REPORT_USE_CASES,
    inject: [Database, SOURCES],
    useFactory: (db: Database, sources: MetricSources) =>
      createReportUseCases(db, {
        principal,
        sources,
        days: { today: () => dayOf(), read: dateLabel, write: dateObject },
      }),
  },
  {
    provide: Symbol("report jobs"),
    inject: [REPORT_USE_CASES, Mail],
    useFactory: (reports: ReportUseCases, mail: Mail) => ({
      onApplicationBootstrap: () => mail.dailyMetricClosing(reports.close),
    }),
  },
  recordProvider(
    REPORT_OPERATIONS,
    { reports: REPORT_USE_CASES },
    reportOperations,
  ),
];
