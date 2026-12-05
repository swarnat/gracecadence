import { describe, expect, it } from "vitest";
import { songBeamerSchedule } from "./songbeamer-export.js";

describe("SongBeamer-Ablaufdatei", () => {
  it.each([
    "../Lied.sng",
    "..\\Lied.sng",
    "C:Lied.sng",
    "C:\\Lied.sng",
    "Lied.sng\nFileName=x.sng",
  ])("weist Dateiverweise außerhalb eines Dateinamens ab (%s)", (fileName) => {
    expect(() => songBeamerSchedule([{ title: "Lied", fileName }])).toThrow(
      "SongBeamer-Dateiname",
    );
  });

  it("erhält Reihenfolge, Dateien und Sonderzeichen der Lieder", () => {
    const file = songBeamerSchedule([
      { title: "König's Lied", fileName: "Band.sng" },
      { title: "Lied zwei", fileName: "Zweites.sng" },
    ]);
    expect(file).toContain("object AblaufPlanItems: TAblaufPlanItems\r\n");
    expect(file).toContain("Caption = 'K'#246'nig''s Lied'");
    expect(file.indexOf("FileName = 'Band.sng'")).toBeLessThan(
      file.indexOf("FileName = 'Zweites.sng'"),
    );
    expect(file).toContain("    end>\r\nend\r\n");
  });
});
