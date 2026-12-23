import {
  templateDemand,
  type templateCommands,
  type templateQueries,
} from "@gemeinde/contracts/events";
import type { z } from "zod";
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
function store(tx: Prisma.TransactionClient, enabled: boolean): TemplateStore {
  const visible = (row: EventTemplate) =>
    templateRow(enabled ? row : { ...row, resourceIds: [] });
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
      ).map(visible);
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
        !enabled
          ? []
          : tx.resource.findMany({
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
      return row && visible(row);
    },
    async save(eventGroupId, input, id) {
      return visible(
        id
          ? await tx.eventTemplate.update({
              where: { id },
              data: enabled ? input : { ...input, resourceIds: undefined },
            })
          : await tx.eventTemplate.create({ data: { eventGroupId, ...input } }),
      );
    },
    async archive(id) {
      return visible(
        await tx.eventTemplate.update({
          where: { id },
          data: { archivedAt: new Date() },
        }),
      );
    },
  };
}
type TemplateDeps = WriteDeps;
type Command<Kind extends keyof typeof templateCommands> = z.output<
  (typeof templateCommands)[Kind]
>;
type Query<Kind extends keyof typeof templateQueries> = z.output<
  (typeof templateQueries)[Kind]
>;
const editor = (actor: Actor) => templateEditor(principal(actor));

export function createTemplateUseCases(
  db: Database,
  auth: Auth,
  access: Access,
  enabled: boolean,
) {
  const deps: TemplateDeps = { db, auth, access };
  return {
    list: (actor: Actor, { eventGroupId }: Query<"list">) =>
      db.readOwned("events", (tx) =>
        listTemplates(store(tx, enabled), editor(actor), eventGroupId),
      ),
    options: (actor: Actor, { eventGroupId }: Query<"options">) =>
      db.readOwned("events", (tx) =>
        templateOptions(store(tx, enabled), editor(actor), eventGroupId),
      ),
    create: (actor: Actor, { eventGroupId, input }: Command<"create">) =>
      eventsWrite(deps, actor, (tx) =>
        saveTemplate(store(tx, enabled), editor(actor), input, {
          groupId: eventGroupId,
        }),
      ),
    update: (
      actor: Actor,
      { eventGroupId, templateId, input }: Command<"update">,
    ) =>
      eventsWrite(deps, actor, (tx) =>
        saveTemplate(store(tx, enabled), editor(actor), input, {
          groupId: eventGroupId,
          id: templateId,
        }),
      ),
    archive: (actor: Actor, { eventGroupId, templateId }: Command<"archive">) =>
      eventsWrite(deps, actor, (tx) =>
        archiveTemplate(
          store(tx, enabled),
          editor(actor),
          eventGroupId,
          templateId,
        ),
      ),
  };
}
export type EventTemplateUseCases = ReturnType<typeof createTemplateUseCases>;
