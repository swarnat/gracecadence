import { report, reportFilter } from "@gemeinde/contracts/reports";
import { Controller, Get, Header, Inject } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Actor } from "./access";
import { ApiSession, Contract, Current, Input } from "./http";
import { QUERY_REGISTRY, type QueryRegistry } from "./queries";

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
  @Header("Content-Disposition", 'attachment; filename="auswertung.csv"')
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
}
