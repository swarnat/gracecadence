import type {
  SongDetail,
  SongList,
  SongQuery,
  SongBeamerFile,
  ArrangementView,
} from "@gemeinde/contracts/songs";

export const AGENDA_SONG_LOOKUP = Symbol("song lookup for agenda");

export type SongCredit = Pick<
  SongDetail,
  "id" | "title" | "author" | "songSelectLink"
>;
// The agenda checks its event-group permissions before using this catalog port.
export interface AgendaSongLookup {
  search(filter: SongQuery): Promise<SongList>;
  detail(songId: string): Promise<SongDetail | null>;
  titles(ids: string[]): Promise<{ id: string; title: string }[]>;
  /** What a licence report asks for; the link may come from the CCLI number. */
  credits(ids: string[]): Promise<SongCredit[]>;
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
