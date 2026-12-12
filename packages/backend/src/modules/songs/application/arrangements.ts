import {
  arrangementSongBeamerFileName,
  type SongBeamerFile,
} from "@gemeinde/contracts/songs";
import {
  assertWritable,
  requireAllowed,
  UseCaseError,
} from "@gemeinde/foundation";
import { writeSongBeamerArrangement } from "../domain/songbeamer.js";
import { resolveVerseOrder } from "../domain/songbeamer-sections.js";
import type { SongActor } from "./song-actor.js";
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
    throw UseCaseError.invalid(
      `Der Versmarker „${missing.label}“ in der Versfolge ist diesem Lied nicht eindeutig zugeordnet.`,
    );
}

export function authorizeArrangementRead(actor: SongActor) {
  requireAllowed(actor.canRead);
}

export function authorizeArrangementWrite(actor: SongActor) {
  assertWritable(actor);
  requireAllowed(actor.canArrange);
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
