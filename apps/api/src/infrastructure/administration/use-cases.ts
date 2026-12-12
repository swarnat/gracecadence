import {
  changeDirectoryEntry,
  listDirectoryForManagement,
  listRecentAudit,
  listVisibleDirectory,
  updateParishSettings,
  type DirectoryTransaction,
  administrationActor,
} from "@gemeinde/backend/administration";
import type { Campus, Prisma, Settings } from "@prisma/client";
import { principal, scopesFor, type Access, type Actor } from "../../access";
import type { AdministrationUseCases } from "../../administration-use-cases";
import type { AuditReads } from "../../audit-reads";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { WriteDeps } from "../write-transaction";
import { administrationWrite } from "./write";

const parish = "parish";
/** The person permission level that includes the person status. */
const statusLevel = 2;
const byName = { name: "asc" } as const;
const capabilities = (actor: Actor) => administrationActor(principal(actor));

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

/** The port of an administration write: its clock and transaction. */
function port<Tx>(
  deps: WriteDeps,
  actor: Actor,
  transaction: (tx: Prisma.TransactionClient) => Tx,
) {
  return {
    now: () => new Date(),
    inTransaction: <T>(work: (tx: Tx) => Promise<T>) =>
      administrationWrite(deps, actor, (tx) => work(transaction(tx))),
  };
}

function settingsStore(tx: Prisma.TransactionClient) {
  return {
    save: (data: Prisma.SettingsCreateInput) =>
      tx.settings.upsert({
        where: { id: parish },
        update: data,
        create: data,
      }),
  };
}

function directoryPort(db: Database) {
  const tx = db.readClient("administration");
  return {
    async groupCampuses(ids: string[]) {
      const rows = await tx.group.findMany({
        where: { id: { in: ids } },
        select: { campusId: true },
      });
      return rows.map(({ campusId }) => campusId);
    },
    async eventGroupCampuses(ids: string[]) {
      const rows = await tx.eventGroup.findMany({
        where: { id: { in: ids } },
        select: { campusId: true },
      });
      return rows.map(({ campusId }) => campusId);
    },
    campuses: (ids?: string[]) =>
      tx.campus.findMany({
        where: { archivedAt: null, id: ids && { in: ids } },
        orderBy: byName,
      }),
    statuses: () =>
      tx.personStatus.findMany({
        where: { archivedAt: null },
        orderBy: byName,
      }),
    settings: () => tx.settings.findUnique({ where: { id: parish } }),
  };
}

function directory(db: Database, actor: Actor) {
  return listVisibleDirectory<Campus>(
    { name: "directory.list-visible.v1" },
    {
      rights: actor.rights,
      canReadStatus:
        scopesFor(actor, "person.read", statusLevel).length > 0 ||
        scopesFor(actor, "person.edit", statusLevel).length > 0,
    },
    directoryPort(db),
  );
}

function listEntries(db: Database, kind: "campuses" | "person-statuses") {
  const tx = db.readClient("administration");
  return kind === "campuses"
    ? tx.campus.findMany({ orderBy: byName })
    : tx.personStatus.findMany({ orderBy: byName });
}

export function createAdministrationUseCases(
  db: Database,
  auth: Auth,
  access: Access,
  audit: AuditReads,
): AdministrationUseCases {
  const deps: WriteDeps = { db, auth, access };
  return {
    changeEntry: (actor, command) =>
      changeDirectoryEntry<Campus>(
        command,
        capabilities(actor),
        port(deps, actor, directoryEntries),
      ),
    updateSettings: (actor, command) =>
      updateParishSettings<Settings>(
        command,
        capabilities(actor),
        port(deps, actor, settingsStore),
      ),
    directory: (actor) => directory(db, actor),
    listEntries: (actor, resource) =>
      listDirectoryForManagement<Campus>(
        { name: "directory.list-for-management.v1", resource },
        capabilities(actor).canManageSettings,
        (kind) => listEntries(db, kind),
      ),
    audit: (actor) =>
      listRecentAudit(
        { name: "audit.list-recent.v1" },
        capabilities(actor).canReadAudit,
        audit.recent.bind(audit),
      ),
  };
}
