import {
  metrics,
  metricSources,
  type MetricKey,
  type MetricSourceKey,
} from "@gemeinde/contracts/reports";
import { keysOf } from "@gemeinde/foundation";
import { describe, expect, it } from "vitest";
import {
  closeMonths,
  exportReportCsv,
  getReport,
  tally,
  type Count,
  type FactSource,
  type MetricSources,
  type MonthCounts,
  type ReportActor,
} from "../public.js";

const north = "00000000-0000-4000-8000-000000000001";
const south = "00000000-0000-4000-8000-000000000002";
const choir = "00000000-0000-4000-8000-000000000003";

/** Reports read by somebody with the right for these campuses or for all. */
const reader = (...campusIds: string[]): ReportActor => ({
  simulation: false,
  allows: (permission, target) =>
    permission === "report.read" &&
    (campusIds.includes("*") || campusIds.includes(target?.campusId ?? "-")),
});
const everywhere = reader("*");

type Numbers = (month: string) => Partial<Record<MetricKey, Count[]>>;

function memory(
  numbers: Numbers,
  { today = "2027-02-10", facts = [] as FactSource[] } = {},
) {
  const closings: {
    month: string;
    source: MetricSourceKey;
    counts: MonthCounts;
  }[] = [];
  const counted: string[] = [];
  const sources = Object.fromEntries(
    keysOf(metricSources).map((source) => [
      source,
      (month: { name: string }) => {
        counted.push(source + " " + month.name);
        const known = numbers(month.name);
        return Promise.resolve(
          Object.fromEntries(
            keysOf(metrics)
              .filter((key) => metrics[key].source === source)
              .map((key) => [key, known[key] ?? []]),
          ),
        );
      },
    ]),
  ) as unknown as MetricSources;
  const port = {
    today: () => today,
    sources,
    facts,
    campuses: () =>
      Promise.resolve([
        { id: north, name: "Nord", archived: false },
        { id: south, name: "Süd", archived: true },
      ]),
    partNames: (split: string) =>
      Promise.resolve(
        new Map(split === "EVENT_GROUP" ? [[choir, "Chor"]] : []),
      ),
    closed: (months: string[]) =>
      Promise.resolve(closings.filter(({ month }) => months.includes(month))),
    closedMonths: (source: MetricSourceKey) =>
      Promise.resolve(
        closings
          .filter((entry) => entry.source === source)
          .map(({ month }) => month),
      ),
    close: (month: string, source: MetricSourceKey, counts: MonthCounts) => {
      closings.push({ month, source, counts });
      return Promise.resolve();
    },
  };
  return { port, closings, counted };
}

const query = (from: string, to = from, campusId?: string) => ({
  name: "reports.get.v1" as const,
  filter: { from, to, campusId },
});
async function numbersOf(
  key: MetricKey,
  ...[request, actor, port]: Parameters<typeof getReport>
) {
  const { metrics: rows } = await getReport(request, actor, port);
  return rows.find((row) => row.key === key);
}

describe("getReport", () => {
  const open: Numbers = (month) => ({
    servicesOpen: [
      { campusId: north, partId: choir, value: 2 },
      { campusId: south, partId: null, value: month === "2027-01" ? 3 : 1 },
      { campusId: null, partId: null, value: 1 },
    ],
  });

  it("adds up to the total over campuses, parts and months", async () => {
    const { port } = memory(open);
    expect(
      await numbersOf(
        "servicesOpen",
        query("2027-01", "2027-02"),
        everywhere,
        port,
      ),
    ).toMatchObject({
      total: 10,
      months: [6, 4],
      campuses: [4, 4, 2],
      parts: [
        { name: "Chor", value: 4 },
        { name: "Ohne Angabe", value: 6 },
      ],
      provisional: true,
      previous: 8,
    });
  });

  it("shows only the campuses of the right, and nothing without one", async () => {
    const { port } = memory(open);
    const report = await getReport(query("2027-02"), reader(north), port);
    expect(report.campuses).toEqual([{ id: north, name: "Nord" }]);
    expect(
      report.metrics.find(({ key }) => key === "servicesOpen"),
    ).toMatchObject({ total: 2, campuses: [2], parts: [{ name: "Chor" }] });
    for (const [request, actor] of [
      [query("2027-02"), reader()],
      [query("2027-02", "2027-02", south), reader(north)],
    ] as const)
      await expect(getReport(request, actor, port)).rejects.toMatchObject({
        code: "forbidden",
      });
  });

  it("keeps the column of an archived campus while it has numbers", async () => {
    const names = async (numbers: Numbers) =>
      (
        await getReport(query("2027-02"), everywhere, memory(numbers).port)
      ).campuses.map(({ name }) => name);
    expect(await names(open)).toEqual(["Nord", "Süd", "Ohne Standort"]);
    expect(await names(() => ({}))).toEqual(["Nord", "Ohne Standort"]);
  });

  it("takes the last month of what exists and never guesses", async () => {
    const { port } = memory(() => ({
      people: [{ campusId: north, value: 7 }],
    }));
    expect(
      await numbersOf("people", query("2027-01", "2027-02"), everywhere, port),
    ).toMatchObject({ total: 7, months: [null, 7], previous: null });
    expect(
      await numbersOf("people", query("2027-01"), everywhere, port),
    ).toMatchObject({ total: null, campuses: [null, null], parts: [] });
  });

  it("rejects a period that runs backwards or is too long", async () => {
    const { port } = memory(open);
    for (const request of [
      query("2027-02", "2027-01"),
      query("2026-01", "2027-01"),
    ])
      await expect(getReport(request, everywhere, port)).rejects.toMatchObject({
        code: "invalid",
      });
  });
});

describe("numbers entered by hand", () => {
  /** Four services in January, one of them without a number. */
  const offering: FactSource = ({ name }) =>
    Promise.resolve([
      {
        key: "fact:offering",
        section: "EVENTS" as const,
        label: "Kollekte",
        rule: "Summe",
        unit: "EURO" as const,
        split: "EVENT_GROUP" as const,
        facts:
          name === "2027-01"
            ? [
                { campusId: north, partId: choir, value: 0.1 },
                { campusId: north, partId: choir, value: 0.2 },
                { campusId: south, partId: null, value: 0.6 },
                { campusId: south, partId: null, value: null },
              ]
            : [],
      },
    ]);
  const read = async (from: string, to: string, actor = everywhere) => {
    const { port } = memory(() => ({}), { facts: [offering] });
    const report = await getReport(query(from, to), actor, port);
    return report.metrics.find(({ key }) => key === "fact:offering");
  };

  it("divides by the recorded ones and tells how many are missing", async () => {
    expect(await read("2027-01", "2027-01")).toMatchObject({
      unit: "EURO",
      total: 0.9,
      average: 0.3,
      recorded: { count: 3, expected: 4 },
      campuses: [0.3, 0.6, null],
      parts: [
        { name: "Chor", value: 0.3 },
        { name: "Ohne Angabe", value: 0.6 },
      ],
      provisional: true,
    });
  });

  it("adds up the known months and shows nothing instead of 0", async () => {
    expect(await read("2026-12", "2027-01")).toMatchObject({
      total: 0.9,
      months: [null, 0.9],
      previous: null,
    });
    expect(await read("2026-11", "2026-12")).toMatchObject({
      total: null,
      average: null,
      recorded: { count: 0, expected: 0 },
    });
  });

  it("counts only the visible campuses", async () => {
    expect(await read("2027-01", "2027-01", reader(north))).toMatchObject({
      recorded: { count: 2, expected: 2 },
      provisional: false,
    });
  });
});

describe("closeMonths", () => {
  it("keeps the numbers of closed months", async () => {
    let value = 5;
    const { port, closings, counted } = memory(() => ({
      servicesNeeded: [{ campusId: north, partId: choir, value }],
      people: [{ campusId: north, partId: null, value }],
    }));
    const { port: early } = memory(() => ({}), { today: "2027-02-01" });
    await closeMonths({ ...port, today: early.today });
    const count = closings.length;
    expect(closings.filter(({ source }) => source === "people")).toMatchObject([
      { month: "2027-01", counts: { people: [{ value: 5 }] } },
    ]);

    value = 1;
    counted.length = 0;
    await closeMonths({ ...port, today: early.today });
    expect([closings.length, counted]).toEqual([count, []]);
    expect(
      await numbersOf("servicesNeeded", query("2026-12"), everywhere, port),
    ).toMatchObject({ total: 5, provisional: false });
    // January stays open until the end of February.
    expect(
      await numbersOf("servicesNeeded", query("2027-01"), everywhere, port),
    ).toMatchObject({ total: 1, provisional: true });
    expect(
      await numbersOf("people", query("2027-01"), everywhere, port),
    ).toMatchObject({ total: 5, provisional: false });
  });
});

describe("exportReportCsv", () => {
  it("names the rule of each number", async () => {
    const { port } = memory(() => ({
      servicesOpen: [{ campusId: north, partId: choir, value: 2 }],
    }));
    const csv = await exportReportCsv(
      {
        name: "reports.export-csv.v1",
        filter: { from: "2027-02", to: "2027-02" },
      },
      reader(north),
      port,
    );
    const rows = csv.split("\r\n");
    expect(rows[0]).toContain(
      '"Nord";"Gesamt";"Vorjahr";"Durchschnitt";"Erfasst";"2027-02"',
    );
    expect(rows).toContain(
      `"Offene Dienste";"";"Anzahl";"2";"2";"2";"";"";"2";"vorläufig";"${metrics.servicesOpen.rule}"`,
    );
    expect(rows).toContain(
      '"Offene Dienste";"Chor";"Anzahl";"";"2";"";"";"";"";"";""',
    );
  });
});

describe("tally", () => {
  it("counts per campus and part", () => {
    expect(
      tally([
        { campusId: north, partId: choir },
        { campusId: north, partId: choir },
        { campusId: null },
      ]),
    ).toEqual([
      { campusId: north, partId: choir, value: 2 },
      { campusId: null, partId: undefined, value: 1 },
    ]);
  });
});
