const markers = [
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
].sort((a, b) => b.length - a.length);

const markerLine = new RegExp(
  `^(?:(?:${markers.join("|")})(?: ?[0-9]+[a-z]?)?|(?:Teil|Part) [a-z]) *$`,
  "iu",
);
const unsafeLabel = /[,\p{Cc}\p{Zl}\p{Zp}]/u;
const customPrefix = /^\$\$M=/iu;

export function isSlideSeparator(line: string) {
  return line.trim() === "---";
}

function readMarker(line: string) {
  if (customPrefix.test(line))
    return { kind: "custom" as const, label: line.slice(4) };
  if (markerLine.test(line))
    return { kind: "marker" as const, label: line.trimEnd() };
  return null;
}

type SectionDraft = {
  kind: "marker" | "custom" | "unmarked";
  label: string | null;
  text: string;
};
type PositionedSection = SectionDraft & { position: number };

function unmarked(lines: string[]): SectionDraft {
  return { kind: "unmarked", label: null, text: lines.join("\n") };
}

function readSlide(lines: string[]): SectionDraft[] {
  const index = lines.findIndex((line) => readMarker(line) !== null);
  const marker = readMarker(lines[index] ?? "");
  if (!marker) return [unmarked(lines)];
  const section = { ...marker, text: lines.slice(index + 1).join("\n") };
  return index > 0 ? [unmarked(lines.slice(0, index)), section] : [section];
}

function verseOrderPositions(sections: readonly PositionedSection[]) {
  // Literal labels and generated aliases share the same reference namespace.
  const positions = new Map<string, number | null>();
  for (const { label, kind, position } of sections) {
    if (label === null) continue;
    const key = label.trim().toLowerCase();
    if (!key) continue;
    const candidate = unsafeLabel.test(label) ? null : position;
    const references = kind === "custom" ? [key, "$$m=" + key] : [key];
    for (const reference of references)
      positions.set(reference, positions.has(reference) ? null : candidate);
  }
  return positions;
}

export function songSections(lyrics: string) {
  const drafts: SectionDraft[] = [];
  let slide: string[] = [];
  for (const line of lyrics.split(/\r\n|\n|\r/)) {
    if (isSlideSeparator(line)) {
      drafts.push(...readSlide(slide));
      slide = [];
    } else slide.push(line);
  }
  drafts.push(...readSlide(slide));

  const sections = drafts.map((draft, index) => ({
    ...draft,
    position: index + 1,
  }));
  const positions = verseOrderPositions(sections);
  return sections.map((section) => ({
    ...section,
    marker:
      positions.get(section.label?.trim().toLowerCase() ?? "") ===
      section.position
        ? section.label
        : null,
  }));
}

export function resolveVerseOrder(
  order: string[],
  sections: readonly PositionedSection[],
) {
  const positions = verseOrderPositions(sections);
  return order.map((label) => ({
    label,
    position: unsafeLabel.test(label)
      ? null
      : (positions.get(label.trim().toLowerCase()) ?? null),
  }));
}
