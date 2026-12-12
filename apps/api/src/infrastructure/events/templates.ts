import { templateDemand } from "@gemeinde/contracts/events";
import {
  archiveTemplate,
  listTemplates,
  saveTemplate,
  templateOptions,
  type TemplateStore,
} from "@gemeinde/backend/events";
import type { EventTemplate, Prisma } from "@prisma/client";
import { allows, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import { verifyWriteActor } from "../../security";

export const templateRow = (row: EventTemplate) => ({
  ...row,
  services: templateDemand.array().parse(row.services),
  archivedAt: row.archivedAt?.toISOString() ?? null,
});
function store(tx: Prisma.TransactionClient): TemplateStore {
  const select = { id: true, name: true } as const;
  const orderBy = { name: "asc" } as const;
  return {
    async group(eventGroupId) {
      const record = await tx.eventGroup.findFirst({
        where: { id: eventGroupId, archivedAt: null },
        select: { campusId: true },
      });
      return record && { eventGroupId, campusId: record.campusId };
    },
    async list(eventGroupId) {
      return (
        await tx.eventTemplate.findMany({
          where: { eventGroupId, archivedAt: null },
          orderBy,
        })
      ).map(templateRow);
    },
    async options(campusId) {
      const [eventTypes, venues, services, resources] = await Promise.all([
        tx.eventType.findMany({ select, orderBy }),
        tx.venue.findMany({
          where: { campusId, archivedAt: null },
          select,
          orderBy,
        }),
        tx.service.findMany({
          where: {
            archivedAt: null,
            category: { archivedAt: null },
            team: { state: "ACTIVE", OR: [{ campusId }, { campusId: null }] },
          },
          select,
          orderBy,
        }),
        tx.resource.findMany({
          where: { campusId, archivedAt: null },
          select,
          orderBy,
        }),
      ]);
      return { eventTypes, venues, services, resources };
    },
    async load(eventGroupId, id) {
      const row = await tx.eventTemplate.findFirst({
        where: { id, eventGroupId, archivedAt: null },
      });
      return row && templateRow(row);
    },
    async save(eventGroupId, input, id) {
      return templateRow(
        id
          ? await tx.eventTemplate.update({ where: { id }, data: input })
          : await tx.eventTemplate.create({ data: { eventGroupId, ...input } }),
      );
    },
    async archive(id) {
      return templateRow(
        await tx.eventTemplate.update({
          where: { id },
          data: { archivedAt: new Date() },
        }),
      );
    },
  };
}
export function createTemplateUseCases(
  db: Database,
  auth: Auth,
  access: Access,
) {
  const context = (actor: Actor) => ({
    simulation: actor.simulation,
    manage: (target: { campusId: string; eventGroupId: string }) =>
      allows(actor.rights, "eventGroup.manage", target),
    use: (target: { campusId: string; eventGroupId: string }) =>
      allows(actor.rights, "calendar.edit", target),
  });
  return {
    list: (actor: Actor, groupId: string) =>
      db.readOwned("events", (tx) =>
        listTemplates(store(tx), context(actor), groupId),
      ),
    options: (actor: Actor, groupId: string) =>
      db.readOwned("events", (tx) =>
        templateOptions(store(tx), context(actor), groupId),
      ),
    save: (
      actor: Actor,
      groupId: string,
      input: Parameters<typeof saveTemplate>[2],
      id?: string,
    ) =>
      db.writeOwned(
        "events",
        actor.personId,
        (tx) => saveTemplate(store(tx), context(actor), input, { groupId, id }),
        verifyWriteActor(auth, access, actor),
      ),
    archive: (actor: Actor, groupId: string, id: string) =>
      db.writeOwned(
        "events",
        actor.personId,
        (tx) => archiveTemplate(store(tx), context(actor), groupId, id),
        verifyWriteActor(auth, access, actor),
      ),
  };
}
