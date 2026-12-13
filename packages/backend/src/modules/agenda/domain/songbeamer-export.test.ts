import { describe, expect, it } from "vitest";
import { songBeamerSchedule } from "./songbeamer-export.js";

describe("SongBeamer schedule file", () => {
  it.each([
    "../Lied.sng",
    "..\\Lied.sng",
    "C:Lied.sng",
    "C:\\Lied.sng",
    "Lied.sng\nFileName=x.sng",
  ])("rejects file references beyond a plain file name (%s)", (fileName) => {
    expect(() => songBeamerSchedule([{ title: "Lied", fileName }])).toThrow(
      "SongBeamer-Dateiname",
    );
  });

  it("keeps order, files and special characters of the songs", () => {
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
