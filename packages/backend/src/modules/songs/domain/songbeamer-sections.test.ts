import { describe, expect, it } from "vitest";
import { readSongBeamer } from "./songbeamer.js";

function song(text: string, header = "") {
  return readSongBeamer(
    "Test.sng",
    Buffer.from(header + "---\r\n" + text),
    1024 * 1024,
  );
}

describe("SongBeamer-Versmarker", () => {
  it.each([
    "Intro",
    "Vers",
    "Verse",
    "Strophe",
    "Pre-Bridge",
    "Bridge",
    "Misc",
    "Pre-Refrain",
    "Refrain",
    "Pre-Chorus",
    "Chorus",
    "Pre-Coda",
    "Zwischenspiel",
    "Instrumental",
    "Interlude",
    "Coda",
    "Ending",
    "Ende",
    "Outro",
    "Teil",
    "Part",
    "Chor",
    "Solo",
    "Breakdown",
    "Vamp",
    "Turnaround",
    "Tag",
    "Andere",
    "Mittelteil",
    "Schluss",
    "Gesprochen",
    "Oberstimme",
    "Schluss-Chorus",
    "Post-Chorus",
    "Mid-Section",
    "Rap",
    "Spoken Words",
    "Ostinato Refrain",
    "Descant",
    "Unbekannt",
    "Unbenannt",
    "Unknown",
  ])("erkennt %s als eigenen Marker", (marker) => {
    expect(song(marker + "\r\nText").sections).toEqual([
      { position: 1, kind: "marker", label: marker, marker, text: "Text" },
    ]);
  });

  it.each(["vErS 1", "Verse 2", "Vers 1a", "Chorus 2B", "Part A", "Teil Z"])(
    "erhält Schreibweise und Suffix von %s",
    (label) => {
      expect(song(label + "\r\nText").sections[0]?.label).toBe(label);
    },
  );

  it.each(["Vers1b", "Vers1", "Vers1a", "Verse2", "pRe-ChOrUs20B"])(
    "erkennt %s ohne Leerzeichen und erhält die Schreibweise",
    (label) => {
      const { sections, originalVerseOrder } = song(
        label + "\nText",
        "#VerseOrder=" + label + "\n",
      );
      expect(sections).toEqual([
        { position: 1, kind: "marker", label, marker: label, text: "Text" },
      ]);
      expect(originalVerseOrder).toEqual([{ label, position: 1 }]);
    },
  );

  it("erhält führenden Text, Leerzeilen, leere Folien und Text am Dateiende", () => {
    expect(
      song(
        "  Unversehrt\r\n\r\nPre-Chorus\r\nA\r\nChorus\r\n\r\n---\r\n---\r\nVersehens im Text\r\n--\r\n---\r\nOutro",
      ).sections,
    ).toEqual([
      {
        position: 1,
        kind: "unmarked",
        label: null,
        marker: null,
        text: "  Unversehrt\n",
      },
      {
        position: 2,
        kind: "marker",
        label: "Pre-Chorus",
        marker: "Pre-Chorus",
        text: "A\nChorus\n",
      },
      { position: 3, kind: "unmarked", label: null, marker: null, text: "" },
      {
        position: 4,
        kind: "unmarked",
        label: null,
        marker: null,
        text: "Versehens im Text\n--",
      },
      {
        position: 5,
        kind: "marker",
        label: "Outro",
        marker: "Outro",
        text: "",
      },
    ]);
  });

  it("erhält benannte, leere und freie benutzerdefinierte Marker als Text", () => {
    const sections = song(
      "$$M=[Ä 🎵, <b>แสง</b>!]\r\nText\r\n---\r\n$$M=\r\nText",
    ).sections;
    expect(sections).toEqual([
      {
        position: 1,
        kind: "custom",
        label: "[Ä 🎵, <b>แสง</b>!]",
        marker: null,
        text: "Text",
      },
      { position: 2, kind: "custom", label: "", marker: null, text: "Text" },
    ]);
  });

  it("behandelt Steuerzeichen und eingebettete Marker als Liedtext", () => {
    const text =
      "Versuch\nChoruswhatever\nIntrovertiert\nVers1bitte\nHier ist Chorus\nVerse\u0001\n $$M=Text\n--- nicht allein";
    expect(song(text).sections).toEqual([
      { position: 1, kind: "unmarked", label: null, marker: null, text },
    ]);
  });

  it("erhält die Reihenfolge und Wiederholungen und kennzeichnet offene Einträge", () => {
    expect(
      song(
        "Vers 1\r\nA\r\n---\r\nVers 2\r\nB\r\n---\r\n$$M=[Ä!]\r\nC",
        "#VerseOrder=Vers 2,Vers 1,Vers 2,Verse 1,[Ä!],$$M=[Ä!],,Vers 1\r\n",
      ).originalVerseOrder,
    ).toEqual([
      { label: "Vers 2", position: 2 },
      { label: "Vers 1", position: 1 },
      { label: "Vers 2", position: 2 },
      { label: "Verse 1", position: null },
      { label: "[Ä!]", position: 3 },
      { label: "$$M=[Ä!]", position: 3 },
      { label: "", position: null },
      { label: "Vers 1", position: 1 },
    ]);
  });

  it("kennzeichnet mehrdeutige Marker und Kommas und ignoriert VerseOrder im Liedtext", () => {
    expect(
      song(
        "Unknown 1\nA\n---\nUnbekannt 2\nB\n---\nChorus\nC\n---\nchorus\nD\n---\n$$M=[A,B]\n#VerseOrder=Unknown 2",
        "#VERSEORDER=Unknown 1,Unbekannt 2,Chorus,[A,B]\n",
      ).originalVerseOrder,
    ).toEqual([
      { label: "Unknown 1", position: 1 },
      { label: "Unbekannt 2", position: 2 },
      { label: "Chorus", position: null },
      { label: "[A", position: null },
      { label: "B]", position: null },
    ]);
  });

  it.each([
    ["X", "$$M=X"],
    [" x ", " $$m=x "],
  ])(
    "erkennt die Kollision zwischen Alias und Literal %s / %s",
    (first, second) => {
      const { sections, originalVerseOrder } = song(
        "$$M=" + first + "\nfirst\n---\n$$M=" + second + "\nsecond",
        "#VerseOrder=X,$$M=X, $$m=x ,$$M=$$M=X\n",
      );
      expect.soft(originalVerseOrder).toEqual([
        { label: "X", position: 1 },
        { label: "$$M=X", position: null },
        { label: " $$m=x ", position: null },
        { label: "$$M=$$M=X", position: 2 },
      ]);
      expect(sections).toMatchObject([
        { label: first, marker: first, text: "first" },
        { label: second, marker: null, text: "second" },
      ]);
    },
  );
});
