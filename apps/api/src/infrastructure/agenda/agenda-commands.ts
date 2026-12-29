import { agendaItems } from "@gemeinde/contracts/agenda";
import {
  reassignAgendaPerson,
  saveAgenda,
  type AgendaWriteTransaction,
} from "@gemeinde/backend/agenda";
import type { Prisma } from "@prisma/client";
import { personWhere, type Access, type Actor } from "../../access";
import type { AgendaPersonReassignment } from "../../agenda-command";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import { agendaIdsForPerson } from "./agenda-person-index";
import { serviceForCampus, teamForCampus } from "../../service-planning-store";
import type { AgendaSongLookup } from "../../song-use-cases";
import { loadAgendaAccess, type AgendaReadDb } from "./agenda-access";
import type { UseCaseInput } from "../use-case-input";
import { agendaWrite } from "./write";

type AgendaWriteDb = AgendaReadDb & {
  eventAgenda: Pick<Prisma.TransactionClient["eventAgenda"], "upsert">;
} & {
  [Table in "service" | "group" | "person"]: Pick<
    Prisma.TransactionClient[Table],
    "count"
  >;
};

function transaction(
  tx: AgendaWriteDb,
  actor: Actor,
  catalog: AgendaSongLookup,
): AgendaWriteTransaction {
  return {
    load: (id) => loadAgendaAccess(tx, actor, id),
    countAssignableServices: (ids, campusId) =>
      tx.service.count({
        where: { id: { in: ids }, ...serviceForCampus(campusId) },
      }),
    countAssignableTeams: (ids, campusId) =>
      tx.group.count({
        where: { id: { in: ids }, ...teamForCampus(campusId) },
      }),
    countVisiblePeople: (ids) =>
      tx.person.count({
        where: { ...personWhere(actor), archivedAt: null, id: { in: ids } },
      }),
    countSongs: catalog.count.bind(catalog),
    validArrangement: catalog.validArrangement.bind(catalog),
    async save(eventId, data) {
      await tx.eventAgenda.upsert({
        where: { eventId },
        create: { eventId, ...data },
        update: data,
      });
    },
  };
}

export function createAgendaCommands(
  db: Database,
  auth: Auth,
  access: Access,
  catalog: AgendaSongLookup,
) {
  return {
    save: (actor: Actor, command: UseCaseInput<typeof saveAgenda>) =>
      saveAgenda(command, actor, {
        inTransaction: (work) =>
          agendaWrite({ db, auth, access }, actor, (tx) =>
            work(transaction(tx, actor, catalog)),
          ),
      }),
  };
}

export type AgendaCommands = ReturnType<typeof createAgendaCommands>;

/** Keeps the tasks, but without the person. */
export function createAgendaErasure(db: Database) {
  const reassign = createAgendaPersonReassignment(db);
  return async (personIds: string[]) => {
    for (const id of personIds) await reassign(id, null);
  };
}

export function createAgendaPersonReassignment(
  db: Database,
): AgendaPersonReassignment {
  return (fromPersonId, toPersonId) =>
    db.joinOwnedWrite("agenda", (tx) =>
      reassignAgendaPerson(
        { name: "agenda.reassign-person.v1", fromPersonId, toPersonId },
        {
          async findAssignments(personId) {
            const ids = await agendaIdsForPerson(db, personId);
            const agendas = await tx.eventAgenda.findMany({
              where: { id: { in: ids } },
              select: { id: true, items: true },
            });
            return agendas.map(({ id, items }) => ({
              id,
              items: agendaItems.parse(items),
            }));
          },
          async updateAssignments(id, items) {
            await tx.eventAgenda.update({
              where: { id },
              data: { items, revision: { increment: 1 } },
            });
          },
        },
      ),
    );
}
