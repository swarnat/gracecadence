import { UseCaseError } from "@gemeinde/foundation";

export type DocumentFileKind = "PDF" | "COVER";
function latin1(data: Uint8Array) {
  return String.fromCharCode(...data);
}
function hex(data: Uint8Array) {
  return Array.from(data, (value) => value.toString(16).padStart(2, "0")).join(
    "",
  );
}

function hasPngEnd(data: Uint8Array) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let offset = 8; offset + 12 <= data.length;) {
    const size = view.getUint32(offset);
    if (offset + 12 + size > data.length) return false;
    if (view.getUint32(offset + 4) === 0x49454e44)
      return size === 0 && view.getUint32(offset + 8) === 0xae426082;
    offset += size + 12;
  }
  return false;
}

export function validateDocumentUpload(
  content: Uint8Array,
  kind: DocumentFileKind,
  limit: number,
) {
  const pdf = kind === "PDF";
  if (content.length > limit)
    throw new UseCaseError(
      "too_large",
      pdf
        ? "Das PDF darf höchstens 15 MiB groß sein."
        : "Das Titelbild darf höchstens 3 MiB groß sein.",
    );
  if (pdf) {
    if (
      !/%PDF-(1\.\d|2\.0)[\r\n]/.test(latin1(content.subarray(0, 1033))) ||
      !/%%EOF[\t\n\f\r ]*$/.test(
        latin1(content.subarray(-1024)).replaceAll("\0", " "),
      )
    )
      throw new UseCaseError("invalid", "Bitte lade eine PDF-Datei hoch.");
    return "application/pdf";
  }
  if (
    content.length >= 45 &&
    hex(content.subarray(0, 16)) === "89504e470d0a1a0a0000000d49484452" &&
    hasPngEnd(content)
  )
    return "image/png";
  if (
    content.length >= 4 &&
    hex(content.subarray(0, 3)) === "ffd8ff" &&
    content.some((byte, index) => byte === 0xff && content[index + 1] === 0xd9)
  )
    return "image/jpeg";
  throw new UseCaseError(
    "invalid",
    "Bitte lade ein Titelbild im JPG- oder PNG-Format hoch.",
  );
}
