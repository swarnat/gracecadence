import { UseCaseError } from "@gemeinde/foundation";

function delphiString(value: string) {
  const parts: string[] = [];
  let literal = "";
  for (let index = 0; index < value.length; index++) {
    const unit = value.charCodeAt(index);
    if (unit >= 32 && unit < 127) {
      literal += value[index] === "'" ? "''" : value[index];
      continue;
    }
    if (literal) parts.push("'" + literal + "'");
    literal = "";
    parts.push("#" + unit);
  }
  if (literal || !parts.length) parts.push("'" + literal + "'");
  return parts.join("");
}

function songFileName(fileName: string, title: string) {
  if (!/^[^/\\:\p{Cc}\p{Zl}\p{Zp}]+\.sng$/iu.test(fileName))
    throw new UseCaseError(
      "invalid",
      `„${title}“ braucht einen SongBeamer-Dateinamen ohne Pfadangabe.`,
    );
  return delphiString(fileName);
}

export function songBeamerSchedule(
  songs: { title: string; fileName: string; verseOrder?: string[] }[],
) {
  const items = songs.map(({ title, fileName, verseOrder }) =>
    [
      "    item",
      `      Caption = ${delphiString(title)}`,
      "      Color = clBlue",
      `      FileName = ${songFileName(fileName, title)}`,
      ...(verseOrder?.length
        ? [`      VerseOrder = ${delphiString(verseOrder.join(","))}`]
        : []),
      "      Props = []",
      "    end",
    ].join("\r\n"),
  );
  return (
    "object AblaufPlanItems: TAblaufPlanItems\r\n  items = <" +
    (items.length ? "\r\n" + items.join("\r\n") : "") +
    ">\r\nend\r\n"
  );
}
