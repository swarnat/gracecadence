import { imageMediaType, UseCaseError } from "@gemeinde/foundation";

export type DocumentFileKind = "PDF" | "COVER";
function latin1(data: Uint8Array) {
  return String.fromCharCode(...data);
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
      throw UseCaseError.invalid("Bitte lade eine PDF-Datei hoch.");
    return "application/pdf";
  }
  const mediaType = imageMediaType(content);
  if (mediaType) return mediaType;
  throw UseCaseError.invalid(
    "Bitte lade ein Titelbild im JPG- oder PNG-Format hoch.",
  );
}
