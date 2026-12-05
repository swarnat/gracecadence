import {
  arrangementSongBeamerFileName,
  type SongBeamerFile,
} from "@gemeinde/contracts/songs";
import { UseCaseError } from "@gemeinde/foundation";
import { writeSongBeamerArrangement } from "../domain/songbeamer.js";
import { resolveVerseOrder } from "../domain/songbeamer-sections.js";
import { describeSongText } from "./use-cases.js";

export function validateArrangementVerseOrder(
  order: string[],
  song: Parameters<typeof describeSongText>[0],
) {
  const { sections } = describeSongText(song);
  const missing = resolveVerseOrder(order, sections).find(
    ({ position }) => position === null,
  );
  if (missing)
    throw new UseCaseError(
      "invalid",
      `Der Versmarker „${missing.label}“ in der Versfolge ist diesem Lied nicht eindeutig zugeordnet.`,
    );
}

export function authorizeArrangementWrite(actor: {
  simulation: boolean;
  edit: boolean;
}) {
  if (actor.simulation || !actor.edit)
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
}

export function arrangementSongBeamerFile(
  id: string,
  original: Uint8Array,
  order: string[] | null,
): SongBeamerFile {
  return {
    fileName: arrangementSongBeamerFileName(id),
    content: writeSongBeamerArrangement(original, order ?? []),
  };
}
