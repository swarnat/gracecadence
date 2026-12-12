import type {
  ImportSongBeamerCommand,
  SongBeamerFile,
  SongDetail,
  SongDetailsInput,
  SongList,
  SongQuery,
  SongSummary,
  SongTag,
  ArrangementInput,
  ArrangementView,
} from "@gemeinde/contracts/songs";
import type { Actor } from "./access";

export const SONG_USE_CASES = Symbol("song use cases");
export const AGENDA_SONG_LOOKUP = Symbol("song lookup for agenda");
export const ARRANGEMENT_USE_CASES = Symbol("song arrangement use cases");
export interface ArrangementUseCases {
  list(actor: Actor, songId: string): Promise<ArrangementView[]>;
  save(
    actor: Actor,
    songId: string,
    input: ArrangementInput,
    id?: string,
  ): Promise<ArrangementView>;
  archive(actor: Actor, songId: string, id: string): Promise<ArrangementView>;
  updateScore(
    actor: Actor,
    songId: string,
    id: string,
    bytes: Uint8Array,
  ): Promise<ArrangementView>;
  songBeamer(actor: Actor, songId: string, id: string): Promise<SongBeamerFile>;
  score(
    actor: Actor,
    songId: string,
    id: string,
  ): Promise<Uint8Array<ArrayBuffer>>;
}

export interface SongUseCases {
  search(actor: Actor, filter: SongQuery): Promise<SongList>;
  detail(actor: Actor, songId: string): Promise<SongDetail>;
  tags(actor: Actor): Promise<SongTag[]>;
  updateDetails(
    actor: Actor,
    songId: string,
    input: SongDetailsInput,
  ): Promise<SongDetail>;
  importSong(
    actor: Actor,
    command: ImportSongBeamerCommand,
  ): Promise<SongSummary>;
  download(
    actor: Actor,
    songId: string,
  ): Promise<{ content: Uint8Array<ArrayBuffer>; fileName: string }>;
}

// The agenda checks its event-group permissions before using this catalog port.
export interface AgendaSongLookup {
  search(filter: SongQuery): Promise<SongList>;
  detail(songId: string): Promise<SongDetail | null>;
  titles(ids: string[]): Promise<{ id: string; title: string }[]>;
  files(
    ids: string[],
  ): Promise<{ id: string; title: string; fileName: string }[]>;
  count(ids: string[]): Promise<number>;
  arrangements(
    songIds: string[],
    linkedIds?: string[],
  ): Promise<ArrangementView[]>;
  validArrangement(songId: string, id: string): Promise<boolean>;
  arrangementSongBeamer(
    songId: string,
    id: string,
  ): Promise<SongBeamerFile | null>;
  arrangementScore(id: string): Promise<Uint8Array<ArrayBuffer> | null>;
}
