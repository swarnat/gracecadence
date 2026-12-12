import { UseCaseError } from "@gemeinde/foundation";
import {
  isSlideSeparator,
  resolveVerseOrder,
  songSections,
} from "./songbeamer-sections.js";

// Some Node builds decode the Windows-1252 extension bytes as C1 controls.
const windows1252Extensions =
  "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";
const verseOrderHeader = /^[\t ]*#[\t ]*verseorder[\t ]*=/iu;

function decodeWindows1252(content: Uint8Array) {
  return new TextDecoder("windows-1252")
    .decode(content)
    .replace(
      /[\u0080-\u009f]/gu,
      (character) =>
        windows1252Extensions[character.charCodeAt(0) - 0x80] ?? character,
    );
}

function decodeSongBeamer(content: Uint8Array) {
  try {
    if (content[0] === 0xff && content[1] === 0xfe)
      return new TextDecoder("utf-16le", { fatal: true }).decode(content);
    if (content[0] === 0xfe && content[1] === 0xff)
      return new TextDecoder("utf-16be", { fatal: true }).decode(content);
    if (content[0] === 0xef && content[1] === 0xbb && content[2] === 0xbf)
      return new TextDecoder("utf-8", { fatal: true }).decode(content);
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(content);
    } catch {
      return decodeWindows1252(content);
    }
  } catch {
    throw new UseCaseError(
      "invalid",
      "Die Lieddatei enthält eine ungültige Zeichenkodierung.",
    );
  }
}

function songDocument(content: Uint8Array) {
  const decoded = decodeSongBeamer(content);
  const parts = decoded.split(/(\r\n|\n|\r)/);
  const lines: { text: string; ending: string }[] = [];
  for (let index = 0; index < parts.length; index += 2)
    lines.push({ text: parts[index] ?? "", ending: parts[index + 1] ?? "" });
  const firstSlide = lines.findIndex(({ text }) => isSlideSeparator(text));
  if (firstSlide < 0 || decoded.includes("\0"))
    throw new UseCaseError(
      "invalid",
      "Die Datei enthält keinen gültigen SongBeamer-Folientrenner.",
    );
  return {
    header: lines.slice(0, firstSlide),
    slides: lines.slice(firstSlide),
  };
}

function songFileName(filename: string, size: number, limit: number) {
  const fileName = filename.split(/[\\/]/).at(-1) ?? "";
  if (!/^.{1,250}\.sng$/iu.test(fileName) || /\p{Cc}/u.test(fileName))
    throw new UseCaseError(
      "invalid",
      "Wähle eine SongBeamer-Datei mit der Endung .sng.",
    );
  if (size > limit)
    throw new UseCaseError(
      "invalid",
      "Eine Lieddatei darf höchstens 1 MiB groß sein.",
    );
  return fileName;
}

/** CCLI song numbers are plain digits; anything else is ignored. */
function ccliSongNumber(value: string | undefined) {
  const number = value?.trim() ?? "";
  return /^\d{1,10}$/.test(number) ? number : null;
}

export function readSongBeamer(
  filename: string,
  content: Uint8Array,
  limit: number,
) {
  const fileName = songFileName(filename, content.length, limit);
  const { header, slides } = songDocument(content);
  const metadata = new Map<string, string>();
  let order = "";
  for (const { text } of header) {
    if (verseOrderHeader.test(text)) {
      order = text.slice(text.indexOf("=") + 1);
      continue;
    }
    const [, name, value] = /^#([^=]+)=(.*)$/.exec(text) ?? [];
    if (name && value !== undefined)
      metadata.set(name.toLowerCase(), value.trim());
  }
  const lyrics = slides
    .slice(1)
    .map(({ text }) => text)
    .join("\n");
  const sections = songSections(lyrics);
  return {
    fileName,
    title: metadata.get("title") || fileName.slice(0, -4),
    author: metadata.get("author") || "",
    melody: metadata.get("melody") || "",
    ccli: ccliSongNumber(metadata.get("ccli")),
    lyrics: lyrics.trim(),
    sections,
    originalVerseOrder: resolveVerseOrder(
      order.trim() ? order.split(",") : [],
      sections,
    ),
    content,
  };
}

export function writeSongBeamerArrangement(
  content: Uint8Array,
  order: string[],
) {
  const { header, slides } = songDocument(content);
  const clean = header.filter(({ text }) => !verseOrderHeader.test(text));
  if (order.length) {
    const ending = header[0]?.ending || slides[0]?.ending || "\r\n";
    clean.push({ text: "#VerseOrder=" + order.join(","), ending });
  }
  const text = [...clean, ...slides]
    .map(({ text, ending }) => text + ending)
    .join("");
  return new TextEncoder().encode("\uFEFF" + text);
}
