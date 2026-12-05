import {
  agendaItems,
  type AgendaChangeTasks,
} from "@gemeinde/contracts/agenda";
import type { Database } from "../../database";

export function createAgendaChangeTasks(db: Database): AgendaChangeTasks {
  return async (eventId) => {
    const tx = db.readClient("agenda");
    const agenda = await tx.eventAgenda.findUnique({
      where: { eventId },
      select: { items: true },
    });
    const tasks = agendaItems
      .parse(agenda?.items ?? [])
      .flatMap(({ tasks }) => tasks);
    const ids = [
      ...new Set(tasks.flatMap(({ personId }) => (personId ? [personId] : []))),
    ];
    const people = await tx.person.findMany({
      where: { id: { in: ids }, archivedAt: null },
      select: { id: true, email: true },
    });
    const lookup = new Map(people.map(({ id, email }) => [id, email]));
    return tasks.flatMap(({ personId, title }) =>
      personId && lookup.has(personId)
        ? [{ personId, title, email: lookup.get(personId) ?? null }]
        : [],
    );
  };
}
