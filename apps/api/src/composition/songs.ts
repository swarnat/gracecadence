import {
  arrangementCommands,
  arrangementQueries,
  importSongBeamerCommand,
  songsDownloadOriginalQuery,
  songsGetLyricsQuery,
  songsSearchQuery,
  songsTagsListQuery,
  updateSongDetailsCommand,
} from "@gemeinde/contracts/songs";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createArrangementUseCases,
  type ArrangementUseCases,
} from "../infrastructure/songs/arrangements";
import { createSongLookup } from "../infrastructure/songs/catalog";
import {
  createSongUseCases,
  type SongUseCases,
} from "../infrastructure/songs/use-cases";
import { AGENDA_SONG_LOOKUP } from "../song-use-cases";
import { recordProvider } from "./record-provider";

const SONG_USE_CASES = Symbol("song use cases");
const ARRANGEMENT_USE_CASES = Symbol("song arrangement use cases");
export const SONG_OPERATIONS = Symbol("song operations");

function songOperations({
  songs,
  arrangements,
}: {
  songs: SongUseCases;
  arrangements: ArrangementUseCases;
}) {
  return {
    commands: [
      operation(updateSongDetailsCommand, songs.updateDetails),
      operation(importSongBeamerCommand, songs.importSong),
      operation(arrangementCommands.create, arrangements.create),
      operation(arrangementCommands.update, arrangements.update),
      operation(arrangementCommands.archive, arrangements.archive),
      operation(arrangementCommands.score, arrangements.updateScore),
    ],
    queries: [
      operation(songsSearchQuery, songs.search),
      operation(songsGetLyricsQuery, songs.detail),
      operation(songsDownloadOriginalQuery, songs.download),
      operation(songsTagsListQuery, songs.tags),
      operation(arrangementQueries.list, arrangements.list),
      operation(arrangementQueries.songBeamer, arrangements.songBeamer),
      operation(arrangementQueries.score, arrangements.score),
    ],
  };
}
export type SongOperations = ReturnType<typeof songOperations>;

export const songProviders: Provider[] = [
  {
    provide: AGENDA_SONG_LOOKUP,
    inject: [Database],
    useFactory: createSongLookup,
  },
  {
    provide: SONG_USE_CASES,
    inject: [Database, Auth, Access, AGENDA_SONG_LOOKUP],
    useFactory: createSongUseCases,
  },
  {
    provide: ARRANGEMENT_USE_CASES,
    inject: [Database, Auth, Access],
    useFactory: createArrangementUseCases,
  },
  recordProvider(
    SONG_OPERATIONS,
    { songs: SONG_USE_CASES, arrangements: ARRANGEMENT_USE_CASES },
    songOperations,
  ),
];
