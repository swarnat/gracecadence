import { UseCaseError } from "@gemeinde/foundation";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFStream,
  type PDFObject,
} from "pdf-lib";

const activeNames = new Set([
  "AA",
  "EmbeddedFiles",
  "JavaScript",
  "JS",
  "RichMedia",
  "XFA",
]);
const activeActions = new Set([
  "GoToE",
  "ImportData",
  "JavaScript",
  "Launch",
  "Movie",
  "Rendition",
  "Sound",
  "SubmitForm",
]);

const activeSubtypes = new Set(["3D", "FileAttachment", "RichMedia"]);

function nameIn(dict: PDFDict, key: string, names: ReadonlySet<string>) {
  const value = dict.lookup(PDFName.of(key));
  return value instanceof PDFName && names.has(value.decodeText());
}

/** Whether a dictionary starts an action, embeds a file or holds scripts. */
function isActive(dict: PDFDict) {
  return (
    nameIn(dict, "S", activeActions) ||
    nameIn(dict, "Subtype", activeSubtypes) ||
    nameIn(dict, "Type", new Set(["EmbeddedFile"])) ||
    dict.keys().some((name) => activeNames.has(name.decodeText()))
  );
}

/** The objects an object refers to directly. */
function children(object: PDFObject): PDFObject[] {
  if (object instanceof PDFStream) return [object.dict];
  if (object instanceof PDFArray) return object.asArray();
  if (object instanceof PDFDict) return object.values();
  return [];
}

async function loadPdf(content: Uint8Array) {
  try {
    const pdf = await PDFDocument.load(content, { throwOnInvalidObject: true });
    if (pdf.getPageCount()) return pdf;
  } catch {
    // Reported below with the same message as a PDF without pages.
  }
  throw UseCaseError.invalid(
    "Die PDF-Datei muss lesbar und unverschlüsselt sein.",
  );
}

export async function inspectPdf(content: Uint8Array) {
  const pdf = await loadPdf(content);
  const pending = pdf.context
    .enumerateIndirectObjects()
    .map(([, object]) => object);
  const seen = new Set<PDFObject>();
  for (let object = pending.pop(); object; object = pending.pop()) {
    if (seen.has(object)) continue;
    seen.add(object);
    if (object instanceof PDFDict && isActive(object))
      throw UseCaseError.invalid(
        "Das PDF enthält aktive Inhalte oder eingebettete Dateien. Exportiere es als statisches PDF.",
      );
    pending.push(...children(object));
  }
}
