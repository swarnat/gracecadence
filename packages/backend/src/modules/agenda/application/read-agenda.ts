import type { AgendaQuery, AgendaTemplate } from "@gemeinde/contracts/agenda";
import {
  arrangementSongBeamerFileName,
  type SongBeamerFile,
  type SongDetail,
  type SongList,
  type SongQuery,
  type ArrangementView,
} from "@gemeinde/contracts/songs";
import { agendaTimeline, UseCaseError } from "@gemeinde/foundation";
import { songBeamerSchedule } from "../domain/songbeamer-export.js";
import type { AgendaItem } from "../domain/agenda.js";

type Query<Name extends AgendaQuery["name"]> = Extract<
  AgendaQuery,
  { name: Name }
>;

type AgendaEvent = {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  venue: string;
  group: string;
};

type AgendaReadState = {
  event: AgendaEvent;
  campusId: string;
  revision: number;
  items: AgendaItem[];
  template: AgendaTemplate;
  blocks: AgendaTemplate;
  canRead: boolean;
  canEdit: boolean;
  canAssign: boolean;
  canChooseSongs: boolean;
};

type Team = { id: string; name: string };
type Service = Team & { teamId: string };

export interface AgendaReadPort {
  load(eventId: string): Promise<AgendaReadState | null>;
  people(
    ids: string[],
  ): Promise<{ id: string; firstName: string; lastName: string }[]>;
  songFiles(
    ids: string[],
  ): Promise<{ id: string; title: string; fileName: string }[]>;
  songs(ids: string[]): Promise<{ id: string; title: string }[]>;
  arrangements(
    songIds: string[],
    linkedIds?: string[],
  ): Promise<ArrangementView[]>;
  arrangementSongBeamer(
    songId: string,
    id: string,
  ): Promise<SongBeamerFile | null>;
  arrangementScore(id: string): Promise<Uint8Array<ArrayBuffer> | null>;
  services(ids: string[]): Promise<Service[]>;
  teams(ids: string[]): Promise<Team[]>;
  assignableServices(campusId: string): Promise<Service[]>;
  assignableTeams(campusId: string): Promise<Team[]>;
  searchSongs(filter: SongQuery): Promise<SongList>;
  song(id: string): Promise<SongDetail | null>;
  upcomingAssignments(): Promise<
    Pick<AgendaReadState, "event" | "items" | "canRead">[]
  >;
}

async function readContext(port: AgendaReadPort, eventId: string) {
  const state = await port.load(eventId);
  if (!state) throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
  if (!state.canRead)
    throw new UseCaseError(
      "forbidden",
      "Für diesen Ablaufplan fehlt die Berechtigung.",
    );
  return state;
}

function linkedIds(
  items: AgendaItem[],
  reference: (item: AgendaItem) => string | null | undefined,
) {
  return [
    ...new Set(
      items.flatMap((item) => {
        const id = reference(item);
        return id ? [id] : [];
      }),
    ),
  ];
}

function choices<T extends Team>(linked: T[], selectable: T[]) {
  const options = new Map<string, T & { selectable: boolean }>();
  for (const item of linked)
    options.set(item.id, { ...item, selectable: false });
  for (const item of selectable)
    options.set(item.id, { ...item, selectable: true });
  return [...options.values()].sort((a, b) =>
    a.name.localeCompare(b.name, "de"),
  );
}

export async function getAgenda(
  query: Query<"agenda.get.v1">,
  port: AgendaReadPort,
) {
  const {
    event,
    campusId,
    items,
    template,
    blocks,
    revision,
    canEdit,
    canAssign,
    canChooseSongs,
  } = await readContext(port, query.eventId);
  const personIds = [
    ...new Set(
      items.flatMap((item) =>
        item.tasks.flatMap((task) => (task.personId ? [task.personId] : [])),
      ),
    ),
  ];
  const [
    people,
    songs,
    services,
    selectableServices,
    selectableTeams,
    arrangements,
  ] = await Promise.all([
    port.people(personIds),
    port.songs(linkedIds(items, (item) => item.song?.id)),
    port.services(linkedIds(items, (item) => item.serviceId)),
    canAssign ? port.assignableServices(campusId) : [],
    canAssign ? port.assignableTeams(campusId) : [],
    port.arrangements(
      canChooseSongs ? linkedIds(items, (item) => item.song?.id) : [],
      linkedIds(items, (item) => item.song?.arrangementId),
    ),
  ]);
  const teams = await port.teams([
    ...linkedIds(items, (item) => item.teamId),
    ...services.map((service) => service.teamId),
  ]);
  return {
    event: {
      title: event.title,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      venue: event.venue,
      group: event.group,
    },
    items,
    template: canEdit ? template : [],
    blocks: canEdit ? blocks : [],
    revision,
    canEdit,
    canAssign,
    canChooseSongs,
    people,
    songs,
    arrangements,
    services: choices(services, selectableServices),
    teams: choices(teams, selectableTeams),
  };
}

export async function listAgendaArrangements(
  port: AgendaReadPort,
  eventId: string,
  songId: string,
) {
  if (!(await readContext(port, eventId)).canChooseSongs)
    throw new UseCaseError("forbidden", "Forbidden");
  return port.arrangements([songId]);
}

export async function getAgendaArrangementSongBeamer(
  port: AgendaReadPort,
  eventId: string,
  id: string,
) {
  const { items } = await readContext(port, eventId);
  const song = items.find((item) => item.song?.arrangementId === id)?.song;
  if (!song) throw new UseCaseError("forbidden", "Forbidden");
  const file = await port.arrangementSongBeamer(song.id, id);
  if (!file)
    throw new UseCaseError("not_found", "Die Lieddatei wurde nicht gefunden.");
  return file;
}

export async function getAgendaArrangementScore(
  port: AgendaReadPort,
  eventId: string,
  id: string,
) {
  const { items } = await readContext(port, eventId);
  if (!items.some(({ song }) => song?.arrangementId === id))
    throw new UseCaseError("forbidden", "Forbidden");
  const bytes = await port.arrangementScore(id);
  if (!bytes)
    throw new UseCaseError("not_found", "Die Notendatei wurde nicht gefunden.");
  return bytes;
}

export async function searchAgendaSongs(
  query: Query<"agenda.search-songs.v1">,
  port: AgendaReadPort,
) {
  if (!(await readContext(port, query.eventId)).canChooseSongs)
    throw new UseCaseError("forbidden", "Forbidden");
  return port.searchSongs(query.filter);
}

export async function getLinkedAgendaSong(
  query: Query<"agenda.get-linked-song.v1">,
  port: AgendaReadPort,
) {
  const { items } = await readContext(port, query.eventId);
  if (!items.some((item) => item.song?.id === query.songId))
    throw new UseCaseError("forbidden", "Forbidden");
  const song = await port.song(query.songId);
  if (!song) throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
  return song;
}

export async function listMyAgendaTasks(
  _query: Query<"agenda.list-my-tasks.v1">,
  actor: { personId: string },
  port: AgendaReadPort,
) {
  const agendas = await port.upcomingAssignments();
  return agendas
    .flatMap(({ event, items, canRead }) => {
      const timeline = agendaTimeline(event.startsAt, items);
      return items.flatMap((item, position) => {
        const slot = timeline[position];
        if (!slot) return [];
        return item.tasks
          .filter((task) => task.personId === actor.personId)
          .map((task) => ({
            eventId: event.id,
            eventTitle: event.title,
            point: item.title,
            title: task.title,
            startsAt: slot.startsAt,
            venue: event.venue,
            canOpen: canRead,
          }));
      });
    })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

export async function exportSongBeamerAgenda(
  port: AgendaReadPort,
  eventId: string,
) {
  const { items } = await readContext(port, eventId);
  const [files, arrangements] = await Promise.all([
    port.songFiles(linkedIds(items, (item) => item.song?.id)),
    port.arrangements(
      [],
      linkedIds(items, (item) => item.song?.arrangementId),
    ),
  ]);
  const byId = new Map(files.map((file) => [file.id, file]));
  const byArrangementId = new Map(arrangements.map((item) => [item.id, item]));
  return songBeamerSchedule(
    items.flatMap(({ song }) => {
      if (!song) return [];
      const file = byId.get(song.id);
      if (!file) return [];
      const selected = song.arrangementId
        ? byArrangementId.get(song.arrangementId)
        : undefined;
      const arrangement = selected?.songId === song.id ? selected : undefined;
      const verseOrder = arrangement?.verseOrder ?? undefined;
      const fileName =
        arrangement && verseOrder?.length === 0
          ? arrangementSongBeamerFileName(arrangement.id)
          : (arrangement?.songBeamerVariant ?? file.fileName);
      return [{ title: file.title, fileName, verseOrder }];
    }),
  );
}
