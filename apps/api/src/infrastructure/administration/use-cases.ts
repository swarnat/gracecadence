import {
  changeDirectoryEntry,
  listDirectoryForManagement,
  listRecentAudit,
  listVisibleDirectory,
  updateParishSettings,
  type DirectoryTransaction,
} from "@gemeinde/backend/administration";
import type { Campus, Prisma, Settings } from "@prisma/client";
import { allows, scopesFor, type Access, type Actor } from "../../access";
import type { AdministrationUseCases } from "../../administration-use-cases";
import type { AuditReads } from "../../audit-reads";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import { verifyWriteActor } from "../../security";

function directoryEntries(
  tx: Prisma.TransactionClient,
): DirectoryTransaction<Campus> {
  return {
    create: (resource, name) =>
      resource === "campuses"
        ? tx.campus.create({ data: { name } })
        : tx.personStatus.create({ data: { name } }),
    rename: (resource, id, name) =>
      resource === "campuses"
        ? tx.campus.update({ where: { id }, data: { name } })
        : tx.personStatus.update({ where: { id }, data: { name } }),
    setArchivedAt: (resource, id, archivedAt) =>
      resource === "campuses"
        ? tx.campus.update({ where: { id }, data: { archivedAt } })
        : tx.personStatus.update({ where: { id }, data: { archivedAt } }),
    async hasActiveEventGroups(campusId) {
      return !!(await tx.eventGroup.findFirst({
        where: { campusId, archivedAt: null },
        select: { id: true },
      }));
    },
  };
}

export function createAdministrationUseCases(
  db: Database,
  auth: Auth,
  access: Access,
  audit: AuditReads,
): AdministrationUseCases {
  function port<Tx>(
    actor: Actor,
    transaction: (tx: Prisma.TransactionClient) => Tx,
  ) {
    return {
      now: () => new Date(),
      inTransaction<T>(work: (tx: Tx) => Promise<T>) {
        return db.writeOwned(
          "administration",
          actor.personId,
          (tx) => work(transaction(tx)),
          verifyWriteActor(auth, access, actor),
        );
      },
    };
  }
  const settingsActor = (actor: Actor) => ({
    simulation: actor.simulation,
    canManageSettings: allows(actor.rights, "settings.manage"),
  });
  return {
    changeEntry: (actor, command) =>
      changeDirectoryEntry<Campus>(
        command,
        settingsActor(actor),
        port(actor, directoryEntries),
      ),
    updateSettings: (actor, command) =>
      updateParishSettings<Settings>(
        command,
        settingsActor(actor),
        port(actor, (tx) => ({
          save: (data) =>
            tx.settings.upsert({
              where: { id: "parish" },
              update: data,
              create: data,
            }),
        })),
      ),
    directory(actor) {
      const tx = db.readClient("administration");
      return listVisibleDirectory<Campus>(
        { name: "directory.list-visible.v1" },
        {
          rights: actor.rights,
          canReadStatus:
            scopesFor(actor, "person.read", 2).length > 0 ||
            scopesFor(actor, "person.edit", 2).length > 0,
        },
        {
          async groupCampuses(ids) {
            return (
              await tx.group.findMany({
                where: { id: { in: ids } },
                select: { campusId: true },
              })
            ).map(({ campusId }) => campusId);
          },
          async eventGroupCampuses(ids) {
            return (
              await tx.eventGroup.findMany({
                where: { id: { in: ids } },
                select: { campusId: true },
              })
            ).map(({ campusId }) => campusId);
          },
          campuses: (ids) =>
            tx.campus.findMany({
              where: { archivedAt: null, id: ids && { in: ids } },
              orderBy: { name: "asc" },
            }),
          statuses: () =>
            tx.personStatus.findMany({
              where: { archivedAt: null },
              orderBy: { name: "asc" },
            }),
          settings: () => tx.settings.findUnique({ where: { id: "parish" } }),
        },
      );
    },
    listEntries: (actor, resource) =>
      listDirectoryForManagement<Campus>(
        { name: "directory.list-for-management.v1", resource },
        settingsActor(actor).canManageSettings,
        (kind) =>
          kind === "campuses"
            ? db
                .readClient("administration")
                .campus.findMany({ orderBy: { name: "asc" } })
            : db
                .readClient("administration")
                .personStatus.findMany({ orderBy: { name: "asc" } }),
      ),
    audit: (actor) =>
      listRecentAudit(
        { name: "audit.list-recent.v1" },
        allows(actor.rights, "audit.read") &&
          allows(actor.rights, "person.read", {}, 5),
        audit.recent.bind(audit),
      ),
  };
}
