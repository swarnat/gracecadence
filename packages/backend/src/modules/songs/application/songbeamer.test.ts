import { describe, expect, it } from "vitest";
import { songFileLimit } from "@gemeinde/contracts/songs";
import {
  readSongBeamer,
  writeSongBeamerArrangement,
} from "../domain/songbeamer.js";

describe("SongBeamer files", () => {
  const text =
    "#Title=Lied für dich\r\n#Chords=AQID\r\n#VerseOrder=Refrain,Vers 1,Refrain\r\n---\r\nVers 1\r\nÜberall\r\n---\r\nRefrain";
  const files = {
    "UTF-8 mit BOM": Buffer.from("\uFEFF" + text),
    "UTF-8 ohne BOM": Buffer.from(text),
    "UTF-16LE": Buffer.from("\uFEFF" + text, "utf16le"),
    "UTF-16BE": Buffer.from("\uFEFF" + text, "utf16le").swap16(),
    "Windows-1252": Buffer.from(text, "latin1"),
  };

  it.each(Object.entries(files))(
    "reads %s and keeps the original file",
    (_encoding, bytes) => {
      const song = readSongBeamer("Anbetung.sng", bytes, songFileLimit);
      expect(song.title).toBe("Lied für dich");
      expect(song.lyrics).toBe("Vers 1\nÜberall\n---\nRefrain");
      expect(song.content).toBe(bytes);
      expect(song.originalVerseOrder).toEqual([
        { label: "Refrain", position: 2 },
        { label: "Vers 1", position: 1 },
        { label: "Refrain", position: 2 },
      ]);
      const exportBytes = writeSongBeamerArrangement(bytes, [
        "Vers 1",
        "Refrain",
        "Vers 1",
      ]);
      const roundTrip = readSongBeamer(
        "Arrangement.sng",
        exportBytes,
        songFileLimit,
      );
      expect(roundTrip.sections).toEqual(song.sections);
      expect(roundTrip.originalVerseOrder.map(({ label }) => label)).toEqual([
        "Vers 1",
        "Refrain",
        "Vers 1",
      ]);
      expect(new TextDecoder().decode(exportBytes)).toBe(
        text.replace(
          "#VerseOrder=Refrain,Vers 1,Refrain",
          "#VerseOrder=Vers 1,Refrain,Vers 1",
        ),
      );
    },
  );

  it("reads typographic CP1252 characters in text and verse markers", () => {
    const bytes = Buffer.concat([
      Buffer.from("#VerseOrder=[Ruf]\n---\n$$M=[Ruf]\nGr", "latin1"),
      Buffer.from([0xfc, 0xdf, 0x65, 0x20, 0x92, 0x96, 0x80]),
    ]);
    expect(
      readSongBeamer("Test.sng", bytes, songFileLimit).sections[0]?.text,
    ).toBe("Grüße ’–€");
  });

  it("rejects files without SongBeamer slide separators", () => {
    expect(() =>
      readSongBeamer(
        "keine-folien.sng",
        Buffer.from("Nur Text"),
        songFileLimit,
      ),
    ).toThrow("Folientrenner");
  });
});
