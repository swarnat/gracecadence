import {
  getAgenda,
  exportSongBeamerAgenda,
  getAgendaArrangementScore,
  getAgendaArrangementSongBeamer,
  listAgendaArrangements,
  getLinkedAgendaSong,
  listMyAgendaTasks,
  searchAgendaSongs,
  canReadAgenda,
  type AgendaReadPort,
} from "@gemeinde/backend/agenda";
import { agendaTemplate } from "@gemeinde/contracts/agenda";
import { dto } from "@gemeinde/shared";
import { principal, type Actor } from "../../access";
import type { AgendaQueries } from "../../agenda-query";
import type { Database } from "../../database";
import { agendaIdsForPerson } from "./agenda-person-index";
import { activeEvents } from "../../event-view";
import { serviceForCampus, teamForCampus } from "../../service-planning-store";
import type { AgendaSongLookup } from "../../song-use-cases";
import { loadAgendaAccess } from "./agenda-access";

const serviceFields = { id: true, name: true, teamId: true } as const;
const teamFields = { id: true, name: true } as const;
const personFields = { id: true, firstName: true, lastName: true } as const;

type AgendaEventRow = NonNullable<
  Awaited<ReturnType<typeof loadAgendaAccess>>
>["event"];

function eventSummary(
  event: Pick<AgendaEventRow, "id" | "appointment" | "eventGroup">,
) {
  const { title, startsAt, endsAt, venue } = event.appointment;
  return {
    id: event.id,
    title,
    startsAt,
    endsAt,
    venue: [venue.name, venue.room, venue.address].filter(Boolean).join(" · "),
    group: event.eventGroup.name,
  };
}

type AgendaReadClient = ReturnType<Database["readClient"]>;

/** The agenda with its event; editors also get the presets of the event type. */
async function loadAgenda(
  tx: AgendaReadClient,
  actor: Actor,
  eventId: string,
  includePresets: boolean,
) {
  const state = await loadAgendaAccess(tx, actor, eventId);
  if (!state) return null;
  const config =
    includePresets && state.canEdit
      ? await tx.eventCustomData.findUnique({
          where: { eventId },
          select: {
            type: { select: { agendaTemplate: true, agendaBlocks: true } },
          },
        })
      : null;
  return {
    ...state,
    event: eventSummary(state.event),
    template: agendaTemplate.parse(config?.type?.agendaTemplate ?? []),
    blocks: agendaTemplate.parse(config?.type?.agendaBlocks ?? []),
  };
}

/** Agendas of events still to come in which the actor has a task. */
async function upcomingAssignments(
  db: Database,
  tx: AgendaReadClient,
  actor: Actor,
) {
  const ids = await agendaIdsForPerson(db, actor.personId);
  const records = await tx.eventAgenda.findMany({
    where: {
      id: { in: ids },
      event: {
        ...activeEvents,
        appointment: {
          ...activeEvents.appointment,
          endsAt: { gt: new Date() },
        },
      },
    },
    include: {
      event: {
        include: {
          appointment: { include: { venue: true } },
          eventGroup: true,
        },
      },
    },
  });
  return records.map(({ event, items }) => ({
    event: eventSummary(event),
    items: dto.agendaItems.parse(items),
    canRead: canReadAgenda(principal(actor), {
      campusId: event.eventGroup.campusId,
      eventGroupId: event.eventGroupId,
    }),
  }));
}

function catalogPort(catalog: AgendaSongLookup) {
  return {
    songs: catalog.titles.bind(catalog),
    songFiles: catalog.files.bind(catalog),
    arrangements: catalog.arrangements.bind(catalog),
    arrangementSongBeamer: catalog.arrangementSongBeamer.bind(catalog),
    arrangementScore: catalog.arrangementScore.bind(catalog),
    searchSongs: catalog.search.bind(catalog),
    song: catalog.detail.bind(catalog),
  };
}

function planningPort(tx: AgendaReadClient) {
  return {
    services: (ids: string[]) =>
      tx.service.findMany({
        where: { id: { in: ids } },
        select: serviceFields,
      }),
    teams: (ids: string[]) =>
      tx.group.findMany({
        where: { id: { in: ids } },
        select: teamFields,
      }),
    assignableServices: (campusId: string) =>
      tx.service.findMany({
        where: serviceForCampus(campusId),
        select: serviceFields,
      }),
    assignableTeams: (campusId: string) =>
      tx.group.findMany({
        where: teamForCampus(campusId),
        select: teamFields,
      }),
  };
}

function readPort(
  db: Database,
  actor: Actor,
  catalog: AgendaSongLookup,
  includePresets = false,
): AgendaReadPort {
  const tx = db.readClient("agenda");
  return {
    load: (eventId) => loadAgenda(tx, actor, eventId, includePresets),
    people: (ids) =>
      tx.person.findMany({
        where: { id: { in: ids } },
        select: personFields,
      }),
    ...catalogPort(catalog),
    ...planningPort(tx),
    upcomingAssignments: () => upcomingAssignments(db, tx, actor),
  };
}

export function createAgendaQueries(
  db: Database,
  catalog: AgendaSongLookup,
): AgendaQueries {
  return {
    arrangements: (actor, eventId, songId) =>
      listAgendaArrangements(readPort(db, actor, catalog), eventId, songId),
    exportSongBeamer: (actor, eventId) =>
      exportSongBeamerAgenda(readPort(db, actor, catalog), eventId),
    songBeamer: (actor, eventId, id) =>
      getAgendaArrangementSongBeamer(readPort(db, actor, catalog), eventId, id),
    score: (actor, eventId, id) =>
      getAgendaArrangementScore(readPort(db, actor, catalog), eventId, id),
    get: (actor, eventId) =>
      getAgenda(
        { name: "agenda.get.v1", eventId },
        readPort(db, actor, catalog, true),
      ),
    listMyTasks: (actor) =>
      listMyAgendaTasks(
        { name: "agenda.list-my-tasks.v1" },
        actor,
        readPort(db, actor, catalog),
      ),
    searchSongs: (actor, eventId, filter) =>
      searchAgendaSongs(
        { name: "agenda.search-songs.v1", eventId, filter },
        readPort(db, actor, catalog),
      ),
    getLinkedSong: (actor, eventId, songId) =>
      getLinkedAgendaSong(
        { name: "agenda.get-linked-song.v1", eventId, songId },
        readPort(db, actor, catalog),
      ),
  };
}
