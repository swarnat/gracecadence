import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { printLetters } from "./letter-pdf";

const heading = { parish: "Kirche am Fluss", date: "31. Dezember 2026" };

it("starts a page for every letter and continues long ones", async () => {
  const letter = {
    address: ["Łukasz Yıldız", "Weg 1", "12345 Ort"],
    subject: "Einladung",
    text: "Hallo Łukasz,\n\nwir freuen uns.\u0007",
  };
  const long = { ...letter, text: "Zeile\n".repeat(100) };
  const pdf = await PDFDocument.load(
    await printLetters([letter, long], heading),
  );
  expect(pdf.getPageCount()).toBe(1 + 3);
});
