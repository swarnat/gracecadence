import { describe, expect, it } from "vitest";
import {
  exportUsageCsv,
  getUsageReport,
  type ReportActor,
  type Use,
  type UsageSources,
} from "../public.js";

const north = "00000000-0000-4000-8000-000000000001";
const south = "00000000-0000-4000-8000-000000000002";
const filter = { from: "2027-01", to: "2027-02" };

const reader = (...campusIds: string[]): ReportActor => ({
  simulation: false,
  allows: (permission, target) =>
    permission === "report.read" && campusIds.includes(target?.campusId ?? "-"),
});
const song = (id: string, value: number): Use => ({
  id,
  texts: [id, "=Autor", ""],
  value,
});

function memory(songs: Record<string, Use[]>) {
  const asked: string[][] = [];
  const usage: UsageSources = {
    songs: ({ name }, campusIds) => {
      asked.push(campusIds);
      return Promise.resolve(songs[name] ?? []);
    },
    resources: null,
  };
  return {
    asked,
    port: {
      usage,
      campuses: () =>
        Promise.resolve([
          { id: north, name: "Nord" },
          { id: south, name: "Süd" },
        ]),
    },
  };
}
const get = { name: "reports.get-usage.v1" as const, filter };

describe("usage", () => {
  const songs = {
    "2027-01": [song("Abend", 1), song("Morgen", 1)],
    "2027-02": [song("Morgen", 2), song("Zeit", 1)],
  };

  it("adds up the months and begins with the most used", async () => {
    const { port } = memory(songs);
    const report = await getUsageReport(get, reader(north), port);
    expect(report.months).toEqual(["2027-01", "2027-02"]);
    // The switched off area has no list.
    expect(report.lists.map(({ key }) => key)).toEqual(["songs"]);
    expect(
      report.lists[0]?.rows.map(({ id, months, total }) => [id, months, total]),
    ).toEqual([
      ["Morgen", [1, 2], 3],
      ["Abend", [1, 0], 1],
      ["Zeit", [0, 1], 1],
    ]);
  });

  it("asks only for the campuses of the right", async () => {
    const { port, asked } = memory(songs);
    await getUsageReport(get, reader(south), port);
    expect(asked).toEqual([[south], [south]]);
    const forbidden = { code: "forbidden" };
    await expect(getUsageReport(get, reader(), port)).rejects.toMatchObject(
      forbidden,
    );
    await expect(
      getUsageReport(
        { ...get, filter: { ...filter, campusId: north } },
        reader(south),
        port,
      ),
    ).rejects.toMatchObject(forbidden);
  });

  it("exports one list and defuses formulas", async () => {
    const { port } = memory(songs);
    const query = { name: "reports.export-usage-csv.v1" as const, filter };
    const text = await exportUsageCsv(
      { ...query, list: "songs" },
      reader(north),
      port,
    );
    expect(text).toContain("Einsätze");
    expect(text).toContain("Morgen");
    expect(text).not.toMatch(/(^|[;"])=Autor/mu);
    await expect(
      exportUsageCsv({ ...query, list: "resources" }, reader(north), port),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});
