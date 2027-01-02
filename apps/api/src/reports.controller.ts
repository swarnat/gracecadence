import {
  report,
  reportFilter,
  usageListKey,
  usageReport,
} from "@gemeinde/contracts/reports";
import {
  Controller,
  Get,
  Header,
  Inject,
  StreamableFile,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import type { Actor } from "./access";
import { ApiSession, Contract, Current, Input } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

const disposition = "Content-Disposition";
const listParam = z.object({ list: usageListKey });

@ApiTags("Auswertungen")
@ApiSession()
@Controller("api/reports")
export class ReportsController {
  constructor(
    @Inject(QUERY_REGISTRY) private readonly queries: QueryRegistry,
  ) {}

  @Get()
  @Contract({
    query: reportFilter,
    response: report,
    summary: "Kennzahlen für einen oder mehrere Monate anzeigen",
  })
  get(
    @Current() actor: Actor,
    @Input("query") filter: Input<typeof reportFilter>,
  ) {
    return this.queries.execute(actor, { name: "reports.get.v1", filter });
  }

  @Get("export.csv")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header(disposition, 'attachment; filename="auswertung.csv"')
  @Contract({
    query: reportFilter,
    response: "csv",
    summary: "Kennzahlen mit Zählregeln als CSV exportieren",
  })
  exportCsv(
    @Current() actor: Actor,
    @Input("query") filter: Input<typeof reportFilter>,
  ) {
    return this.queries.execute(actor, {
      name: "reports.export-csv.v1",
      filter,
    });
  }

  @Get("export.pdf")
  @Header(disposition, 'inline; filename="auswertung.pdf"')
  @Header("Cache-Control", "no-store")
  @Contract({
    query: reportFilter,
    response: "pdf-file",
    summary: "Kennzahlen, Lieder und Ressourcen als PDF zum Drucken",
  })
  async exportPdf(
    @Current() actor: Actor,
    @Input("query") filter: Input<typeof reportFilter>,
  ) {
    const content = await this.queries.execute(actor, {
      name: "reports.export-pdf.v1",
      filter,
    });
    return new StreamableFile(content, { type: "application/pdf" });
  }

  @Get("usage")
  @Contract({
    query: reportFilter,
    response: usageReport,
    summary: "Gespielte Lieder und gebuchte Stunden je Ressource anzeigen",
  })
  usage(
    @Current() actor: Actor,
    @Input("query") filter: Input<typeof reportFilter>,
  ) {
    return this.queries.execute(actor, {
      name: "reports.get-usage.v1",
      filter,
    });
  }

  @Get("usage/:list/export.csv")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header(disposition, 'attachment; filename="nutzung.csv"')
  @Contract({
    params: listParam,
    query: reportFilter,
    response: "csv",
    summary: "Gespielte Lieder oder gebuchte Stunden als CSV exportieren",
  })
  exportUsage(
    @Current() actor: Actor,
    @Input("params") { list }: Input<typeof listParam>,
    @Input("query") filter: Input<typeof reportFilter>,
  ) {
    return this.queries.execute(actor, {
      name: "reports.export-usage-csv.v1",
      list,
      filter,
    });
  }
}
