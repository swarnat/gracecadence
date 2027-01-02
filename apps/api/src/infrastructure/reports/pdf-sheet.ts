import { rgb, type PDFDocument, type PDFFont, type PDFPage } from "pdf-lib";
import { mm, printable, wrapLines, type Fonts } from "../pdf";

export const margin = mm(18);
const bottom = mm(20);
export const size = { title: 20, heading: 13, text: 9, small: 7.5 };
export const lineHeight = { title: 26, heading: 18, text: 12, small: 10 };
type Size = keyof typeof size;
export const color = {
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
export const rowPadding = 4;
const barHeight = 16;
const partIndent = 10;
export const titleHeight = lineHeight.heading + rowPadding;

type Row = {
  label: string;
  notes: string[];
  values: string[];
  /** A detail of the row above. */
  part?: boolean;
  /** Shares of the largest value, drawn as bars above the values. */
  bars?: number[];
};
export type Table = { head: string; columns: string[]; rows: Row[] };

/** Writes from top to bottom and continues on new pages. */
export class Sheet {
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

  private measureHead({ columns }: Table) {
    const titles = columns.map((column) =>
      this.lines(column, "small", this.columnWidth - cellGap, this.fonts.bold),
    );
    const count = Math.max(1, ...titles.map(({ length }) => length));
    return { titles, count, height: count * lineHeight.small + 2 * rowPadding };
  }

  private head(table: Table) {
    const { bold } = this.fonts;
    const { titles, count } = this.measureHead(table);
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
    this.draw(table.head, "small", 0, { font: bold });
    this.top += lineHeight.small + rowPadding;
    this.rule(true);
    this.top += rowPadding;
  }

  private measureRow(row: Row) {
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
    return { left, font, label, notes, bars, height };
  }

  private row(row: Row, table: Table) {
    const { left, font, label, notes, bars, height } = this.measureRow(row);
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
      this.draw(note, "small", left, {
        font: this.fonts.regular,
        muted: true,
      });
      this.top += lineHeight.small;
    }
    this.top = start + height - rowPadding;
    this.rule();
    this.top += rowPadding;
  }

  /**
   * A table below its title. Columns that do not fit next to each other
   * follow in another table. Title, head and first row stay together.
   */
  table({ head, columns, rows }: Table, title?: string) {
    const space = this.width - labelSpace;
    const fitting = Math.floor(space / columnSpace.min);
    const side = Math.min(fitting, columns.length);
    this.columnWidth = Math.min(columnSpace.max, space / side);
    this.labelWidth = this.width - side * this.columnWidth;
    for (let first = 0; first < columns.length; first += fitting) {
      const part = <T>(all: T[]) => all.slice(first, first + fitting);
      const table = {
        head,
        columns: part(columns),
        rows: rows.map((row) => ({
          ...row,
          values: part(row.values),
          ...(row.bars && { bars: part(row.bars) }),
        })),
      };
      const titled = first === 0 ? title : undefined;
      const [firstRow] = table.rows;
      this.reserve(
        (titled ? titleHeight : 0) +
          this.measureHead(table).height +
          (firstRow ? this.measureRow(firstRow).height : 0),
      );
      if (titled) this.heading(titled);
      this.head(table);
      for (const row of table.rows) this.row(row, table);
      this.top += lineHeight.text;
    }
  }

  heading(text: string) {
    this.write(text, "heading", { bold: true });
    this.space(rowPadding);
  }
}
