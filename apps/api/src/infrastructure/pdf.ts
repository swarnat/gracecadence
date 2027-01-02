import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { PDFDocument, type PDFFont } from "pdf-lib";

const resolve = createRequire(__filename).resolve;
/** The standard fonts of PDF lack letters of Polish or Turkish names. */
const loadFont = (name: string) =>
  readFile(resolve(`dejavu-fonts-ttf/ttf/${name}.ttf`));

export type Fonts = { regular: PDFFont; bold: PDFFont };

export const mm = (millimetres: number) => (millimetres * 72) / 25.4;

/** An empty document with the fonts for its text. */
export async function createPdf(): Promise<{ pdf: PDFDocument; fonts: Fonts }> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  // Ligatures would make names hard to search and copy.
  const options = { subset: true, features: { liga: false } };
  return {
    pdf,
    fonts: {
      regular: await pdf.embedFont(await loadFont("DejaVuSans"), options),
      bold: await pdf.embedFont(await loadFont("DejaVuSans-Bold"), options),
    },
  };
}

/** Breaks a paragraph at spaces, and words that are too long anywhere. */
export function wrapLines(
  paragraph: string,
  fits: (line: string) => boolean,
): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of paragraph.split(/\s+/u).filter(Boolean)) {
    const longer = line ? line + " " + word : word;
    if (fits(longer)) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const letter of word) {
      if (line && !fits(line + letter)) {
        lines.push(line);
        line = "";
      }
      line += letter;
    }
  }
  return [...lines, line];
}

/** Control characters have no glyph and would show as boxes. */
export const printable = (text: string) => text.replaceAll(/[^\P{C}\n]/gu, "");
