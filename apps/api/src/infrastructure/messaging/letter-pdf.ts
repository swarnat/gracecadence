import type { Letter } from "@gemeinde/backend/messaging";
import { setImmediate as breathe } from "node:timers/promises";
import {
  PageSizes,
  type PDFDocument,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import { createPdf, mm, printable, wrapLines, type Fonts } from "../pdf";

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
  const { pdf, fonts } = await createPdf();
  for (const letter of letters) {
    drawLetter(pdf, letter, heading, fonts);
    // Hundreds of letters must not hold up other requests.
    await breathe();
  }
  return new Uint8Array(await pdf.save());
}
