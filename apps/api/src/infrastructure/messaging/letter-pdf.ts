import type { Letter } from "@gemeinde/backend/messaging";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { setImmediate as breathe } from "node:timers/promises";
import { PageSizes, PDFDocument, type PDFFont, type PDFPage } from "pdf-lib";

const resolve = createRequire(__filename).resolve;
/** The standard fonts of PDF lack letters of Polish or Turkish names. */
const loadFont = (name: string) =>
  readFile(resolve(`dejavu-fonts-ttf/ttf/${name}.ttf`));

const mm = (millimetres: number) => (millimetres * 72) / 25.4;
/** Places on the page after DIN 5008 B, for envelopes with a window. */
const layout = {
  left: mm(25),
  right: mm(20),
  sender: mm(47),
  address: mm(63),
  body: mm(98),
  nextPage: mm(27),
  bottom: mm(25),
};
const textSize = 10;
const lineHeight = 14;
const senderSize = 7;
const [pageWidth, pageHeight] = PageSizes.A4;
const textWidth = pageWidth - layout.left - layout.right;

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
const printable = (text: string) => text.replaceAll(/[^\P{C}\n]/gu, "");

type Fonts = { regular: PDFFont; bold: PDFFont };
type Heading = { parish: string; date: string };

function drawHead(
  page: PDFPage,
  { address }: Letter,
  { parish, date }: Heading,
  { regular }: Fonts,
) {
  const draw = (text: string, top: number, size = textSize, x = layout.left) =>
    page.drawText(printable(text), {
      x,
      y: pageHeight - top,
      size,
      font: regular,
    });
  draw(parish, layout.sender, senderSize);
  address.forEach((line, index) =>
    draw(line, layout.address - lineHeight + index * lineHeight),
  );
  const width = regular.widthOfTextAtSize(date, textSize);
  draw(
    date,
    layout.body - 2 * lineHeight,
    textSize,
    pageWidth - layout.right - width,
  );
}

function drawLetter(
  pdf: PDFDocument,
  letter: Letter,
  heading: Heading,
  fonts: Fonts,
) {
  let page = pdf.addPage(PageSizes.A4);
  drawHead(page, letter, heading, fonts);
  let top = layout.body;
  const write = (text: string, font: PDFFont) => {
    const fits = (line: string) =>
      font.widthOfTextAtSize(line, textSize) <= textWidth;
    for (const paragraph of printable(text).split("\n"))
      for (const line of wrapLines(paragraph, fits)) {
        if (top > pageHeight - layout.bottom) {
          page = pdf.addPage(PageSizes.A4);
          top = layout.nextPage;
        }
        page.drawText(line, {
          x: layout.left,
          y: pageHeight - top,
          size: textSize,
          font,
        });
        top += lineHeight;
      }
  };
  write(letter.subject, fonts.bold);
  top += lineHeight;
  write(letter.text, fonts.regular);
}

/** Prints every letter on pages of its own. */
export async function printLetters(letters: Letter[], heading: Heading) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  // Ligatures would make names hard to search and copy.
  const options = { subset: true, features: { liga: false } };
  const fonts = {
    regular: await pdf.embedFont(await loadFont("DejaVuSans"), options),
    bold: await pdf.embedFont(await loadFont("DejaVuSans-Bold"), options),
  };
  for (const letter of letters) {
    drawLetter(pdf, letter, heading, fonts);
    // Hundreds of letters must not hold up other requests.
    await breathe();
  }
  return new Uint8Array(await pdf.save());
}
