import { agendaItems } from "@gemeinde/contracts/agenda";
import type { DisclosureOf } from "@gemeinde/contracts/disclosure";
import type { Database } from "../../database";
import { agendaIdsForPerson } from "./agenda-person-index";

/** Tasks in the agendas; the notes of an item are about the event. */
export const createAgendaDisclosure =
  (db: Database): DisclosureOf<"agendaTasks"> =>
  async (personIds) => {
    const ids = new Set<string>();
    for (const personId of personIds)
      for (const id of await agendaIdsForPerson(db, personId)) ids.add(id);
    const agendas = await db.readClient("agenda").eventAgenda.findMany({
      where: { id: { in: [...ids] } },
      select: {
        items: true,
        event: {
          select: { appointment: { select: { title: true, startsAt: true } } },
        },
      },
      orderBy: { event: { appointment: { startsAt: "desc" } } },
    });
    return {
      agendaTasks: agendas.flatMap(({ items, event: { appointment } }) =>
        agendaItems.parse(items).flatMap((item) =>
          item.tasks
            .filter(({ personId }) => personId && personIds.includes(personId))
            .map((task) => ({
              event: appointment.title,
              startsAt: appointment.startsAt.toISOString(),
              item: item.title,
              task: task.title,
            })),
        ),
      ),
    };
  };
