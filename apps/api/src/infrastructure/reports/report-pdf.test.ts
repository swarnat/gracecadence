import type { PrintedReport } from "@gemeinde/backend/reports";
import {
  metrics,
  reportSections,
  usageLists,
} from "@gemeinde/contracts/reports";
import { PageSizes, PDFDocument, PDFPage } from "pdf-lib";
import { expect, it, vi } from "vitest";
import { mm } from "../pdf";
import { printReport } from "./report-pdf";

const heading = { parish: "Łódź am Fluss", date: "2. Januar 2027" };

function printed(campuses: number, months: number, songs: number) {
  const names = Array.from({ length: months }, (_, index) =>
    new Date(Date.UTC(2026, index)).toISOString().slice(0, 7),
  );
  return {
    report: {
      months: names,
      campuses: Array.from({ length: campuses }, (_, index) => ({
        id: String(index),
        name: "Gemeindezentrum Nummer " + String(index),
      })),
      metrics: [
        {
          key: "collection",
          section: "EVENTS",
          label: "Kollekte",
          rule: metrics.people.rule,
          unit: "EURO",
          provisional: true,
          total: 1234567.89,
          average: 12.5,
          recorded: { count: 3, expected: 4 },
          previous: null,
          months: names.map((_, index) => (index ? index * 100.5 : null)),
          campuses: Array.from({ length: campuses }, () => 1234.5),
          parts: [{ name: "Chor", value: 7 }],
        },
      ],
    },
    usage: {
      months: names,
      lists: [
        {
          ...usageLists.songs,
          key: "songs",
          columns: [...usageLists.songs.columns],
          rows: Array.from({ length: songs }, (_, index) => ({
            id: String(index),
            texts: ["Lied " + String(index), "Autor", ""],
            months: names.map(() => 1),
            total: months,
          })),
        },
      ],
    },
  } satisfies PrintedReport;
}

const load = async (...size: Parameters<typeof printed>) =>
  PDFDocument.load(await printReport(printed(...size), heading));

it("prints a small report upright and a wide one across", async () => {
  const small = await load(1, 1, 3);
  expect(small.getTitle()).toBe(
    "Auswertung Januar 2026 · Gemeindezentrum Nummer 0",
  );
  expect(small.getPageCount()).toBe(1);
  const { width, height } = small.getPage(0).getSize();
  expect(width).toBeLessThan(height);

  const wide = await load(3, 12, 0);
  expect(wide.getTitle()).toBe("Auswertung Januar 2026 bis Dezember 2026");
  const across = wide.getPage(0).getSize();
  expect(across.width).toBeGreaterThan(across.height);
});

it("continues long lists and many columns on further pages", async () => {
  const short = await load(1, 1, 5);
  const long = await load(1, 1, 200);
  expect(long.getPageCount()).toBeGreaterThan(short.getPageCount() + 5);
  const few = await load(5, 1, 0);
  const many = await load(40, 1, 0);
  expect(many.getPageCount()).toBeGreaterThan(few.getPageCount());
});

// Printing measures every line, which takes long on a busy computer.
const printingTime = { timeout: 30_000 };

it("keeps long column titles above the footer", printingTime, async () => {
  const draw = vi.spyOn(PDFPage.prototype, "drawText");
  const example = printed(5, 1, 0);
  const { report } = example;
  const campuses = report.campuses.map(({ id }) => ({
    id,
    name: "Gemeindezentrum ".repeat(7).trim(),
  }));
  const parts = (count: number) =>
    Array.from({ length: count }, () => ({ name: "Chor", value: 1 }));
  // Tables of different length, so the next one starts at any height.
  for (const shortest of [0, 5, 10])
    await printReport(
      {
        ...example,
        report: {
          ...report,
          campuses,
          metrics: reportSections.flatMap((section, index) =>
            report.metrics.map((metric) => ({
              ...metric,
              section,
              parts: parts(shortest + index),
            })),
          ),
        },
      },
      heading,
    );
  const heights = draw.mock.calls.map(([, options]) => options?.y ?? 0);
  draw.mockRestore();
  const footer = mm(10);
  const lowest = Math.min(...heights.filter((y) => y !== footer));
  expect(lowest).toBeGreaterThan(mm(20));
  expect(Math.max(...heights)).toBeLessThan(PageSizes.A4[0]);
});
