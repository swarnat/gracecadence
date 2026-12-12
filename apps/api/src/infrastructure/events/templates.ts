import { templateDemand } from "@gemeinde/contracts/events";
import {
  archiveTemplate,
  listTemplates,
  saveTemplate,
  templateEditor,
  templateOptions,
  type TemplateStore,
} from "@gemeinde/backend/events";
import type { EventTemplate, Prisma } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { WriteDeps } from "../write-transaction";
import { eventsWrite } from "./write";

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
type TemplateDeps = WriteDeps;
const editor = (actor: Actor) => templateEditor(principal(actor));

export function createTemplateUseCases(
  db: Database,
  auth: Auth,
  access: Access,
) {
  const deps: TemplateDeps = { db, auth, access };
  return {
    list: (actor: Actor, groupId: string) =>
      db.readOwned("events", (tx) =>
        listTemplates(store(tx), editor(actor), groupId),
      ),
    options: (actor: Actor, groupId: string) =>
      db.readOwned("events", (tx) =>
        templateOptions(store(tx), editor(actor), groupId),
      ),
    save: (
      actor: Actor,
      groupId: string,
      input: Parameters<typeof saveTemplate>[2],
      id?: string,
    ) =>
      eventsWrite(deps, actor, (tx) =>
        saveTemplate(store(tx), editor(actor), input, { groupId, id }),
      ),
    archive: (actor: Actor, groupId: string, id: string) =>
      eventsWrite(deps, actor, (tx) =>
        archiveTemplate(store(tx), editor(actor), groupId, id),
      ),
  };
}
