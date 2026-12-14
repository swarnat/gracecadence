import { describe, expect, it } from "vitest";
import { readSongBeamer } from "./songbeamer.js";

function song(text: string, header = "") {
  return readSongBeamer(
    "Test.sng",
    Buffer.from(header + "---\r\n" + text),
    1024 * 1024,
  );
}

describe("SongBeamer verse markers", () => {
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
  ])("recognizes %s as a marker of its own", (marker) => {
    expect(song(marker + "\r\nText").sections).toEqual([
      { position: 1, kind: "marker", label: marker, marker, text: "Text" },
    ]);
  });

  it.each(["vErS 1", "Verse 2", "Vers 1a", "Chorus 2B", "Part A", "Teil Z"])(
    "keeps spelling and suffix of %s",
    (label) => {
      expect(song(label + "\r\nText").sections[0]?.label).toBe(label);
    },
  );

  it.each(["Vers1b", "Vers1", "Vers1a", "Verse2", "pRe-ChOrUs20B"])(
    "recognizes %s without a space and keeps the spelling",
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

  it("keeps leading text, blank lines, empty slides and text at the end of the file", () => {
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

  it("keeps named, empty and free-form custom markers as text", () => {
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

  it("treats control characters and embedded markers as lyrics", () => {
    const text =
      "Versuch\nChoruswhatever\nIntrovertiert\nVers1bitte\nHier ist Chorus\nVerse\u0001\n $$M=Text\n--- nicht allein";
    expect(song(text).sections).toEqual([
      { position: 1, kind: "unmarked", label: null, marker: null, text },
    ]);
  });

  it("keeps order and repeats and flags unresolved entries", () => {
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

  it("flags ambiguous markers and commas and ignores VerseOrder in lyrics", () => {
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
    "detects the collision between alias and literal %s / %s",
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
