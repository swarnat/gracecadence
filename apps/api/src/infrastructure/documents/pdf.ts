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

export async function inspectPdf(content: Uint8Array) {
  let pdf: PDFDocument;
  try {
    pdf = await PDFDocument.load(content, { throwOnInvalidObject: true });
    if (!pdf.getPageCount()) throw new Error("Missing PDF pages");
  } catch {
    throw new UseCaseError(
      "invalid",
      "Die PDF-Datei muss lesbar und unverschlüsselt sein.",
    );
  }
  const pending = pdf.context
    .enumerateIndirectObjects()
    .map(([, object]) => object);
  const seen = new Set<PDFObject>();
  while (pending.length) {
    const object = pending.pop();
    if (!object) break;
    if (seen.has(object)) continue;
    seen.add(object);
    if (object instanceof PDFStream) {
      pending.push(object.dict);
    } else if (object instanceof PDFArray) {
      for (let index = 0; index < object.size(); index++)
        pending.push(object.get(index));
    } else if (object instanceof PDFDict) {
      const action = object.lookup(PDFName.of("S"));
      const subtype = object.lookup(PDFName.of("Subtype"));
      const type = object.lookup(PDFName.of("Type"));
      if (
        (action instanceof PDFName && activeActions.has(action.decodeText())) ||
        (subtype instanceof PDFName &&
          ["3D", "FileAttachment", "RichMedia"].includes(
            subtype.decodeText(),
          )) ||
        (type instanceof PDFName && type.decodeText() === "EmbeddedFile") ||
        object.keys().some((name) => activeNames.has(name.decodeText()))
      )
        throw new UseCaseError(
          "invalid",
          "Das PDF enthält aktive Inhalte oder eingebettete Dateien. Exportiere es als statisches PDF.",
        );
      for (const [, value] of object.entries()) pending.push(value);
    }
  }
}
