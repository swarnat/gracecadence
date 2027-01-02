import {
  reportsExportPdfQuery,
  type Report,
  type ReportsExportPdfQuery,
  type UsageReport,
} from "@gemeinde/contracts/reports";
import { parseInput } from "@gemeinde/foundation";
import { buildReport, type ReportPort } from "./report.js";
import { buildUsage, type UsagePort } from "./usage.js";
import type { ReportActor } from "./visible-campuses.js";

/** What the printed report shows; it names no people. */
export type PrintedReport = {
  report: Report;
  usage: UsageReport;
};
type PrintPort = ReportPort &
  UsagePort & { print(printed: PrintedReport): Promise<Uint8Array> };

export async function exportReportPdf(
  query: ReportsExportPdfQuery,
  actor: ReportActor,
  port: PrintPort,
) {
  const { filter } = parseInput(reportsExportPdfQuery, query);
  const report = await buildReport(filter, actor, port);
  return port.print({
    report,
    usage: await buildUsage(filter, actor, port),
  });
}
