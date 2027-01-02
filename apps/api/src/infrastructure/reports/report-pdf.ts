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
import {
  PageSizes,
  rgb,
  type PDFDocument,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import { createPdf, mm, printable, wrapLines, type Fonts } from "../pdf";

const margin = mm(18);
const bottom = mm(20);
const size = { title: 20, heading: 13, text: 9, small: 7.5 };
const lineHeight = { title: 26, heading: 18, text: 12, small: 10 };
type Size = keyof typeof size;
const color = {
  text: rgb(0.1, 0.12, 0.16),
  muted: rgb(0.38, 0.41, 0.47),
  line: rgb(0.82, 0.84, 0.88),
  accent: rgb(0.137, 0.275, 0.784),
};
/** The label takes what the columns leave, but at least this. */
const labelSpace = 170;
/** Twelve months and their sum fit next to each other across the page. */
const columnSpace = { min: 42, max: 64 };
const cellGap = 6;
const rowPadding = 4;
const barHeight = 16;
/** More columns than this need the long side of the page. */
const portraitColumns = 5;
const partIndent = 10;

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

type Row = {
  label: string;
  notes: string[];
  values: string[];
  /** A detail of the row above. */
  part?: boolean;
  /** Shares of the largest value, drawn as bars above the values. */
  bars?: number[];
};
type Table = { head: string; columns: string[]; rows: Row[] };

/** Writes from top to bottom and continues on new pages. */
class Sheet {
  private page: PDFPage;
  private top = margin;
  private columnWidth = columnSpace.max;
  private labelWidth = labelSpace;
  readonly width: number;
  private readonly height: number;

  constructor(
    private readonly pdf: PDFDocument,
    private readonly fonts: Fonts,
    private readonly pageSize: [number, number],
  ) {
    this.page = pdf.addPage(pageSize);
    this.width = pageSize[0] - 2 * margin;
    this.height = pageSize[1] - margin - bottom;
  }

  space(points: number) {
    this.top += points;
  }

  /** Starts a page if this much does not fit on the current one. */
  reserve(points: number) {
    if (this.top + points <= margin + this.height) return false;
    this.page = this.pdf.addPage(this.pageSize);
    this.top = margin;
    return true;
  }

  lines(text: string, kind: Size, width: number, font = this.fonts.regular) {
    return wrapLines(
      printable(text),
      (line) => font.widthOfTextAtSize(line, size[kind]) <= width,
    );
  }

  write(
    text: string,
    kind: Size,
    { bold = false, muted = false }: { bold?: boolean; muted?: boolean } = {},
  ) {
    const font = bold ? this.fonts.bold : this.fonts.regular;
    for (const line of this.lines(text, kind, this.width, font)) {
      this.reserve(lineHeight[kind]);
      this.draw(line, kind, 0, { font, muted });
      this.top += lineHeight[kind];
    }
  }

  private draw(
    text: string,
    kind: Size,
    left: number,
    { font, muted = false }: { font: PDFFont; muted?: boolean },
  ) {
    this.page.drawText(text, {
      x: margin + left,
      y: this.pageSize[1] - this.top - size[kind],
      size: size[kind],
      font,
      color: muted ? color.muted : color.text,
    });
  }

  /** Right-aligned in a column; longer texts become smaller. */
  private drawCell(text: string, column: number, font: PDFFont) {
    const width = font.widthOfTextAtSize(text, size.text);
    const scale = Math.min(1, (this.columnWidth - cellGap) / width);
    this.page.drawText(text, {
      x:
        margin +
        this.labelWidth +
        (column + 1) * this.columnWidth -
        width * scale,
      y: this.pageSize[1] - this.top - size.text,
      size: size.text * scale,
      font,
      color: color.text,
    });
  }

  private rule(strong = false) {
    const y = this.pageSize[1] - this.top;
    this.page.drawLine({
      start: { x: margin, y },
      end: { x: margin + this.width, y },
      thickness: strong ? 1 : 0.5,
      color: strong ? color.accent : color.line,
    });
  }

  private head({ head, columns }: Table) {
    const { bold } = this.fonts;
    const titles = columns.map((column) =>
      this.lines(column, "small", this.columnWidth - cellGap, bold),
    );
    const count = Math.max(1, ...titles.map(({ length }) => length));
    const start = this.top;
    titles.forEach((lines, column) => {
      // All titles end at the line below them.
      this.top = start + (count - lines.length) * lineHeight.small;
      for (const line of lines) {
        const width = bold.widthOfTextAtSize(line, size.small);
        const right = this.labelWidth + (column + 1) * this.columnWidth;
        this.draw(line, "small", right - width, { font: bold });
        this.top += lineHeight.small;
      }
    });
    this.top = start + (count - 1) * lineHeight.small;
    this.draw(head, "small", 0, { font: bold });
    this.top += lineHeight.small + rowPadding;
    this.rule(true);
    this.top += rowPadding;
  }

  private row(row: Row, table: Table) {
    const { regular, bold } = this.fonts;
    const left = row.part ? partIndent : 0;
    const width = this.labelWidth - left - cellGap;
    const font = row.part ? regular : bold;
    const label = this.lines(row.label, "text", width, font);
    const notes = row.notes.flatMap((note) => this.lines(note, "small", width));
    const bars = row.bars ? barHeight : 0;
    const height =
      Math.max(
        label.length * lineHeight.text + notes.length * lineHeight.small,
        bars + lineHeight.text,
      ) +
      2 * rowPadding;
    if (this.reserve(height)) this.head(table);

    const start = this.top;
    row.bars?.forEach((share, column) => {
      const tall = share * (barHeight - 4);
      if (tall > 0)
        this.page.drawRectangle({
          x: margin + this.labelWidth + column * this.columnWidth + cellGap,
          y: this.pageSize[1] - start - barHeight + 2,
          width: this.columnWidth - cellGap,
          height: tall,
          color: color.accent,
        });
    });
    this.top = start + bars;
    row.values.forEach((value, column) => this.drawCell(value, column, font));
    this.top = start;
    for (const line of label) {
      this.draw(line, "text", left, { font });
      this.top += lineHeight.text;
    }
    for (const note of notes) {
      this.draw(note, "small", left, { font: regular, muted: true });
      this.top += lineHeight.small;
    }
    this.top = start + height - rowPadding;
    this.rule();
    this.top += rowPadding;
  }

  /** Columns that do not fit next to each other follow in another table. */
  table({ head, columns, rows }: Table) {
    const space = this.width - labelSpace;
    const fitting = Math.floor(space / columnSpace.min);
    const side = Math.min(fitting, columns.length);
    this.columnWidth = Math.min(columnSpace.max, space / side);
    this.labelWidth = this.width - side * this.columnWidth;
    for (let first = 0; first < columns.length; first += fitting) {
      const part = <T>(all: T[]) => all.slice(first, first + fitting);
      const table = { head, columns: part(columns), rows };
      this.reserve(4 * lineHeight.heading);
      this.head(table);
      for (const row of rows)
        this.row(
          {
            ...row,
            values: part(row.values),
            ...(row.bars && { bars: part(row.bars) }),
          },
          table,
        );
      this.top += lineHeight.text;
    }
  }

  heading(text: string) {
    // A heading never stands alone at the end of a page.
    this.reserve(6 * lineHeight.heading);
    this.write(text, "heading", { bold: true });
    this.space(rowPadding);
  }
}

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
    sheet.heading(reportSectionLabels[key]);
    sheet.table(totals(printed, metrics));
    if (report.months.length > 1) sheet.table(course(report.months, metrics));
    // Long reports must not hold up other requests.
    await breathe();
  }
  for (const list of used.lists) {
    if (!list.rows.length) continue;
    sheet.heading(list.label);
    sheet.table(usage(used.months, list));
    await breathe();
  }
  rules(sheet, printed);
  footers(pdf, `${parish} · Auswertung ${subject}`, fonts);
  return new Uint8Array(await pdf.save());
}
