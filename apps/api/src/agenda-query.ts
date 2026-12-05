import type {
  getAgenda,
  exportSongBeamerAgenda,
  getAgendaArrangementScore,
  getAgendaArrangementSongBeamer,
  listAgendaArrangements,
  getLinkedAgendaSong,
  listMyAgendaTasks,
  searchAgendaSongs,
} from "@gemeinde/backend/agenda";
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import type { Actor } from "./access";

export const AGENDA_QUERIES = Symbol("agenda queries");

export interface AgendaQueries {
  exportSongBeamer(
    actor: Actor,
    eventId: string,
  ): ReturnType<typeof exportSongBeamerAgenda>;
  arrangements(
    actor: Actor,
    eventId: string,
    songId: string,
  ): ReturnType<typeof listAgendaArrangements>;
  songBeamer(
    actor: Actor,
    eventId: string,
    id: string,
  ): ReturnType<typeof getAgendaArrangementSongBeamer>;
  score(
    actor: Actor,
    eventId: string,
    id: string,
  ): ReturnType<typeof getAgendaArrangementScore>;
  get(actor: Actor, eventId: string): ReturnType<typeof getAgenda>;
  listMyTasks(actor: Actor): ReturnType<typeof listMyAgendaTasks>;
  searchSongs(
    actor: Actor,
    eventId: string,
    query: z.infer<typeof dto.songQuery>,
  ): ReturnType<typeof searchAgendaSongs>;
  getLinkedSong(
    actor: Actor,
    eventId: string,
    songId: string,
  ): ReturnType<typeof getLinkedAgendaSong>;
}
