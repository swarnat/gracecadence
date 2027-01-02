import type { PrintedReport } from "@gemeinde/backend/reports";
import {
  reportHints,
  reportSectionLabels,
  reportSections,
  type ReportMetric,
  type UsageList,
} from "@gemeinde/contracts/reports";
import { keysOf } from "@gemeinde/foundation";
import { setImmediate as breathe } from "node:timers/promises";
import { PageSizes, type PDFDocument } from "pdf-lib";
import { createPdf, mm, printable, wrapLines, type Fonts } from "../pdf";
import {
  color,
  lineHeight,
  margin,
  rowPadding,
  Sheet,
  size,
  titleHeight,
  type Table,
} from "./pdf-sheet";

/** More columns than this need the long side of the page. */
const portraitColumns = 5;

const numbers = new Intl.NumberFormat("de-DE");
const euros = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
});
const monthStyles = {
  long: { month: "long", year: "numeric" },
  short: { month: "short", year: "numeric" },
} as const;
const monthName = (month: string, style: keyof typeof monthStyles) =>
  new Intl.DateTimeFormat("de-DE", {
    ...monthStyles[style],
    timeZone: "UTC",
  }).format(new Date(month + "-01T00:00:00Z"));

const shown = ({ unit }: ReportMetric, value: number | null) => {
  if (value === null) return "—";
  return (unit === "EURO" ? euros : numbers).format(value);
};

const notesOf = (metric: ReportMetric) => {
  const { provisional, recorded, average } = metric;
  return [
    ...(provisional ? ["vorläufig"] : []),
    ...(recorded?.expected
      ? [
          `Erfasst für ${String(recorded.count)} von ${String(recorded.expected)}`,
        ]
      : []),
    ...(average === null ? [] : ["Durchschnitt: " + shown(metric, average)]),
  ];
};

function totals({ report }: PrintedReport, metrics: ReportMetric[]): Table {
  const several = report.campuses.length > 1;
  const campuses = several ? report.campuses.map(({ name }) => name) : [];
  return {
    head: "Kennzahl",
    columns: [...campuses, "Gesamt", "Vorjahr"],
    rows: metrics.flatMap((metric) => [
      {
        label: metric.label,
        notes: notesOf(metric),
        values: [
          ...(several ? metric.campuses : []),
          metric.total,
          metric.previous,
        ].map((value) => shown(metric, value)),
      },
      ...metric.parts.map(({ name, value }) => ({
        label: name,
        notes: [],
        values: [...campuses.map(() => ""), shown(metric, value), ""],
        part: true,
      })),
    ]),
  };
}

const course = (months: string[], metrics: ReportMetric[]): Table => ({
  head: "Verlauf",
  columns: months.map((month) => monthName(month, "short")),
  rows: metrics.map((metric) => {
    const largest = Math.max(1, ...metric.months.map((value) => value ?? 0));
    return {
      label: metric.label,
      notes: [],
      values: metric.months.map((value) => shown(metric, value)),
      bars: metric.months.map((value) => Math.max(0, value ?? 0) / largest),
    };
  }),
});

const usage = (months: string[], { columns, unit, rows }: UsageList): Table => {
  const several = months.length > 1;
  return {
    head: columns[0] ?? "",
    columns: [
      ...(several ? months.map((month) => monthName(month, "short")) : []),
      unit,
    ],
    rows: rows.map(({ texts: [name = "", ...details], ...row }) => ({
      label: name,
      notes: [details.filter(Boolean).join(" · ")].filter(Boolean),
      values: [...(several ? row.months : []), row.total].map((value) =>
        numbers.format(value),
      ),
    })),
  };
};

function rules(sheet: Sheet, { report, usage: { lists } }: PrintedReport) {
  sheet.reserve(titleHeight + 3 * lineHeight.text);
  sheet.heading("So wird gezählt");
  for (const { label, rule } of [...report.metrics, ...lists]) {
    sheet.reserve(3 * lineHeight.text);
    sheet.write(label, "text", { bold: true });
    sheet.write(rule, "small", { muted: true });
    sheet.space(rowPadding);
  }
  sheet.space(rowPadding);
  for (const hint of keysOf(reportHints)) {
    sheet.write(reportHints[hint], "small", { muted: true });
    sheet.space(rowPadding);
  }
}

function footers(pdf: PDFDocument, text: string, { regular }: Fonts) {
  const pages = pdf.getPages();
  pages.forEach((page, index) => {
    const draw = (line: string, x: number) =>
      page.drawText(line, {
        x,
        y: mm(10),
        size: size.small,
        font: regular,
        color: color.muted,
      });
    const count = `Seite ${String(index + 1)} von ${String(pages.length)}`;
    const width = regular.widthOfTextAtSize(count, size.small);
    const right = page.getWidth() - margin;
    const fits = (line: string) =>
      regular.widthOfTextAtSize(line, size.small) <= right - width - 2 * margin;
    draw(wrapLines(printable(text), fits)[0] ?? "", margin);
    draw(count, right - width);
  });
}

/** The numbers and lists of a period, set for printing on A4. */
export async function printReport(
  printed: PrintedReport,
  { parish, date }: { parish: string; date: string },
) {
  const { report, usage: used } = printed;
  const { pdf, fonts } = await createPdf();
  const [first = "", last = first] = [
    report.months[0],
    report.months[report.months.length - 1],
  ];
  const period = [...new Set([first, last])]
    .map((month) => monthName(month, "long"))
    .join(" bis ");
  const [campus, ...others] = report.campuses;
  // Several campuses stand above their columns.
  const only = campus?.id && !others.length ? " · " + campus.name : "";
  const subject = period + only;
  const columns = Math.max(
    report.campuses.length > 1 ? report.campuses.length + 2 : 2,
    report.months.length > 1 ? report.months.length + 1 : 1,
  );
  const [short, long] = PageSizes.A4;
  const sheet = new Sheet(
    pdf,
    fonts,
    columns > portraitColumns ? [long, short] : [short, long],
  );
  pdf.setTitle("Auswertung " + subject);
  pdf.setLanguage("de-DE");

  sheet.write(parish, "text", { muted: true });
  sheet.write("Auswertung", "title", { bold: true });
  sheet.write(subject, "heading");
  sheet.write("Stand: " + date, "small", { muted: true });
  sheet.space(lineHeight.heading);

  for (const key of reportSections) {
    const metrics = report.metrics.filter(({ section }) => section === key);
    if (!metrics.length) continue;
    sheet.table(totals(printed, metrics), reportSectionLabels[key]);
    if (report.months.length > 1) sheet.table(course(report.months, metrics));
    // Long reports must not hold up other requests.
    await breathe();
  }
  for (const list of used.lists) {
    if (!list.rows.length) continue;
    sheet.table(usage(used.months, list), list.label);
    await breathe();
  }
  rules(sheet, printed);
  footers(pdf, `${parish} · Auswertung ${subject}`, fonts);
  return new Uint8Array(await pdf.save());
}
