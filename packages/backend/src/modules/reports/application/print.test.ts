import { describe, expect, it } from "vitest";
import {
  exportReportPdf,
  type MetricSources,
  type PrintedReport,
  type ReportActor,
} from "../public.js";

const north = "00000000-0000-4000-8000-000000000001";
const south = "00000000-0000-4000-8000-000000000002";
const period = { from: "2027-01", to: "2027-02" };
const query = (campusId?: string) => ({
  name: "reports.export-pdf.v1" as const,
  filter: { ...period, ...(campusId && { campusId }) },
});
const reader = (...campusIds: string[]): ReportActor => ({
  simulation: false,
  allows: (permission, target) =>
    permission === "report.read" && campusIds.includes(target?.campusId ?? "-"),
});

function memory() {
  const printed: PrintedReport[] = [];
  const nothing = () => Promise.resolve({});
  return {
    printed,
    port: {
      today: () => "2027-02-10",
      sources: {
        services: nothing,
        registrations: nothing,
        membershipChanges: nothing,
        members: nothing,
        people: nothing,
      } as unknown as MetricSources,
      facts: [],
      usage: {
        songs: (_: unknown, campusIds: string[]) =>
          Promise.resolve(
            campusIds.map((id) => ({ id, texts: ["Lied " + id], value: 1 })),
          ),
        resources: null,
      },
      campuses: () =>
        Promise.resolve([
          { id: north, name: "Nord", archived: false },
          { id: south, name: "Süd", archived: false },
        ]),
      partNames: () => Promise.resolve(new Map<string, string>()),
      closed: () => Promise.resolve([]),
      closedMonths: () => Promise.resolve([]),
      print: (report: PrintedReport) => {
        printed.push(report);
        return Promise.resolve(new Uint8Array([1]));
      },
    },
  };
}

describe("exportReportPdf", () => {
  it("prints numbers and lists of the visible campuses only", async () => {
    const { port, printed } = memory();
    await exportReportPdf(query(), reader(north, south), port);
    await exportReportPdf(query(south), reader(north, south), port);
    await exportReportPdf(query(), reader(south), port);
    expect(
      printed.map(({ report, usage }) => [
        report.campuses.map(({ name }) => name),
        usage.lists.flatMap(({ rows }) => rows.map(({ id }) => id)),
      ]),
    ).toEqual([
      [
        ["Nord", "Süd"],
        [north, south],
      ],
      [["Süd"], [south]],
      [["Süd"], [south]],
    ]);
  });

  it("prints nothing without the right", async () => {
    const { port, printed } = memory();
    const forbidden = { code: "forbidden" };
    await expect(
      exportReportPdf(query(), reader(), port),
    ).rejects.toMatchObject(forbidden);
    await expect(
      exportReportPdf(query(north), reader(south), port),
    ).rejects.toMatchObject(forbidden);
    expect(printed).toEqual([]);
  });
});
