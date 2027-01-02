import type { UsageSource } from "@gemeinde/backend/reports";
import { agendaItems } from "@gemeinde/contracts/agenda";
import type { Database } from "../../database";
import { activeEvents } from "../../event-view";

/** Counts a song once for each event whose agenda holds it. */
export const createSongUse =
  (db: Database): UsageSource =>
  async ({ from, until }, campusIds) => {
    const now = new Date();
    const agendas = await db.readClient("agenda").eventAgenda.findMany({
      where: {
        event: {
          ...activeEvents,
          appointment: {
            archivedAt: null,
            startsAt: { gte: from, lt: until < now ? until : now },
          },
          eventGroup: { archivedAt: null, campusId: { in: campusIds } },
        },
      },
      select: { items: true },
    });
    const uses = new Map<string, number>();
    for (const { items } of agendas) {
      const songs = agendaItems.parse(items).flatMap(({ song }) => song ?? []);
      for (const id of new Set(songs.map((song) => song.id)))
        uses.set(id, (uses.get(id) ?? 0) + 1);
    }
    const songs = await db.readClient("agenda").song.findMany({
      where: { id: { in: [...uses.keys()] } },
      select: { id: true, title: true, author: true, songSelectUrl: true },
    });
    return songs.map(({ id, title, author, songSelectUrl }) => ({
      id,
      texts: [title, author, songSelectUrl ?? ""],
      value: uses.get(id) ?? 0,
    }));
  };
