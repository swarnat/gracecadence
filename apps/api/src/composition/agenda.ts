import { features } from "../config";
import {
  agendaArrangementQueries,
  agendaGetLinkedSongQuery,
  agendaGetQuery,
  agendaListMyTasksQuery,
  agendaSearchSongsQuery,
  exportSongBeamerQuery,
  saveAgendaCommand,
} from "@gemeinde/contracts/agenda";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { AGENDA_PERSON_REASSIGNMENT } from "../agenda-command";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createAgendaCommands,
  createAgendaErasure,
  createAgendaPersonReassignment,
  type AgendaCommands,
} from "../infrastructure/agenda/agenda-commands";
import {
  createAgendaQueries,
  type AgendaQueries,
} from "../infrastructure/agenda/agenda-queries";
import { createAgendaChangeTasks } from "../infrastructure/agenda/change-tasks";
import { createSongUse } from "../infrastructure/agenda/song-use";
import { AGENDA_SONG_LOOKUP, type AgendaSongLookup } from "../song-use-cases";
import { recordProvider } from "./record-provider";
import {
  AGENDA_CHANGE_TASKS,
  PERSON_DISCLOSURE,
  PERSON_ERASURE,
  USAGE_SOURCES,
} from "./tokens";
import { createAgendaDisclosure } from "../infrastructure/agenda/disclosure";

const AGENDA_COMMANDS = Symbol("agenda commands");
const AGENDA_QUERIES = Symbol("agenda queries");
export const AGENDA_OPERATIONS = Symbol("agenda operations");

function agendaOperations({
  commands,
  queries,
}: {
  commands: AgendaCommands;
  queries: AgendaQueries;
}) {
  return {
    commands: [operation(saveAgendaCommand, commands.save)],
    queries: [
      operation(agendaGetQuery, queries.get),
      operation(agendaSearchSongsQuery, queries.searchSongs),
      operation(agendaGetLinkedSongQuery, queries.getLinkedSong),
      operation(agendaListMyTasksQuery, queries.listMyTasks),
      operation(agendaArrangementQueries.list, queries.arrangements),
      operation(agendaArrangementQueries.songBeamer, queries.songBeamer),
      operation(agendaArrangementQueries.score, queries.score),
      operation(exportSongBeamerQuery, queries.exportSongBeamer),
    ],
  };
}
export type AgendaOperations = ReturnType<typeof agendaOperations>;

export const agendaProviders: Provider[] = [
  {
    provide: AGENDA_CHANGE_TASKS,
    inject: [Database],
    useFactory: (db: Database) =>
      createAgendaChangeTasks(db, features.modules.agenda),
  },
  {
    provide: USAGE_SOURCES.songs,
    inject: [Database, AGENDA_SONG_LOOKUP],
    useFactory: (db: Database, songs: AgendaSongLookup) =>
      features.modules.agenda ? createSongUse(db, songs) : null,
  },
  {
    provide: AGENDA_COMMANDS,
    inject: [Database, Auth, Access, AGENDA_SONG_LOOKUP],
    useFactory: createAgendaCommands,
  },
  {
    provide: AGENDA_QUERIES,
    inject: [Database, AGENDA_SONG_LOOKUP],
    useFactory: createAgendaQueries,
  },
  {
    provide: PERSON_DISCLOSURE.agenda,
    inject: [Database],
    useFactory: createAgendaDisclosure,
  },
  {
    provide: PERSON_ERASURE.agenda,
    inject: [Database],
    useFactory: createAgendaErasure,
  },
  {
    provide: AGENDA_PERSON_REASSIGNMENT,
    inject: [Database],
    useFactory: createAgendaPersonReassignment,
  },
  recordProvider(
    AGENDA_OPERATIONS,
    { commands: AGENDA_COMMANDS, queries: AGENDA_QUERIES },
    agendaOperations,
  ),
];
