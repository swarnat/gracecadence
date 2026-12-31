import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { printLetters, wrapLines } from "./letter-pdf";

const heading = { parish: "Kirche am Fluss", date: "31. Dezember 2026" };

it("breaks lines at spaces and long words anywhere", () => {
  const fits = (line: string) => line.length <= 6;
  expect(wrapLines("Zum Fest am Sonntag", fits)).toEqual([
    "Zum",
    "Fest",
    "am",
    "Sonnta",
    "g",
  ]);
  expect(wrapLines("", fits)).toEqual([""]);
});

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
