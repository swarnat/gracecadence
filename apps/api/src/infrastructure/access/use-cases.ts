import {
  accessActor,
  changeAccessGrant,
  changeRoleBundle,
  explainAccess,
  listAccessGrants,
  listRoleBundles,
  type BundleTransaction,
  type GrantTransaction,
} from "@gemeinde/backend/access";
import { permissionEntry } from "@gemeinde/contracts/access";
import type { Bundle, Grant, Prisma } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import { activeMemberships } from "../../primitives";
import type { UseCaseInput } from "../use-case-input";
import { accessWrite } from "./write";

function bundles(tx: Prisma.TransactionClient): BundleTransaction<Bundle> {
  return {
    async activeGrantScopes(bundleId) {
      const rows = await tx.grant.findMany({
        where: { bundleId, archivedAt: null },
        select: { scope: true },
      });
      return rows.map(({ scope }) => scope);
    },
    create: (data) => tx.bundle.create({ data }),
    update: (id, data) => tx.bundle.update({ where: { id }, data }),
    async recordRevision(bundleId, content) {
      await tx.bundleRevision.create({ data: { bundleId, ...content } });
    },
    setArchivedAt: (id, archivedAt) =>
      tx.bundle.update({ where: { id }, data: { archivedAt } }),
    async archiveActiveGrants(bundleId, archivedAt) {
      await tx.grant.updateMany({
        where: { bundleId, archivedAt: null },
        data: { archivedAt },
      });
    },
  };
}

function grants(tx: Prisma.TransactionClient): GrantTransaction<Grant> {
  return {
    async loadGroup(id) {
      const group = await tx.group.findUnique({
        where: { id },
        include: { type: true },
      });
      return (
        group && {
          typeId: group.typeId,
          state: group.state,
          purpose: group.type.purpose,
        }
      );
    },
    async roleBelongsToType(id, typeId) {
      return !!(await tx.groupRole.findFirst({
        where: { id, typeId },
        select: { id: true },
      }));
    },
    async targetExists(scope, id) {
      const select = { id: true } as const;
      switch (scope) {
        case "GROUP":
          return !!(await tx.group.findFirst({
            where: { id, state: { not: "ARCHIVED" } },
            select,
          }));
        case "CAMPUS":
          return !!(await tx.campus.findFirst({
            where: { id, archivedAt: null },
            select,
          }));
        case "EVENT_GROUP":
          return !!(await tx.eventGroup.findFirst({
            where: { id, archivedAt: null },
            select,
          }));
      }
    },
    async loadBundlePermissions(id) {
      const bundle = await tx.bundle.findFirst({
        where: { id, archivedAt: null },
        select: { entries: true },
      });
      return (
        bundle &&
        permissionEntry
          .array()
          .parse(bundle.entries)
          .map(({ permission }) => permission)
      );
    },
    loadGrant: (id) => tx.grant.findUnique({ where: { id } }),
    archiveGrant: (id, archivedAt, activeOnly) =>
      tx.grant.update({
        where: { id, archivedAt: activeOnly ? null : undefined },
        data: { archivedAt },
      }),
    createGrant: (data) => tx.grant.create({ data }),
  };
}

export function createAccessUseCases(db: Database, auth: Auth, access: Access) {
  const port = <Tx>(
    actor: Actor,
    transaction: (tx: Prisma.TransactionClient) => Tx,
  ) => ({
    now: () => new Date(),
    inTransaction: <T>(work: (tx: Tx) => Promise<T>) =>
      accessWrite({ db, auth, access }, actor, (tx) =>
        access.preserveAccessManagers(() => work(transaction(tx))),
      ),
  });
  return {
    changeBundle: (
      actor: Actor,
      request: UseCaseInput<typeof changeRoleBundle>,
    ) =>
      changeRoleBundle<Bundle>(
        request,
        accessActor(principal(actor)),
        port(actor, bundles),
      ),
    changeGrant: (
      actor: Actor,
      request: UseCaseInput<typeof changeAccessGrant>,
    ) =>
      changeAccessGrant<Grant>(
        request,
        accessActor(principal(actor)),
        port(actor, grants),
      ),
    listBundles: (actor: Actor, query: UseCaseInput<typeof listRoleBundles>) =>
      listRoleBundles(query, accessActor(principal(actor)), () =>
        db.readClient("access").bundle.findMany({ orderBy: { name: "asc" } }),
      ),
    listGrants: (actor: Actor, query: UseCaseInput<typeof listAccessGrants>) =>
      listAccessGrants(query, accessActor(principal(actor)), () =>
        db
          .readClient("access")
          .grant.findMany({ orderBy: { createdAt: "desc" } }),
      ),
    explain: (actor: Actor, request: UseCaseInput<typeof explainAccess>) =>
      explainAccess(request, accessActor(principal(actor)), {
        async target(id, at) {
          const subject = await db.readClient("access").person.findUnique({
            where: { id },
            select: {
              campusId: true,
              memberships: {
                where: activeMemberships(at),
                select: { groupId: true },
              },
            },
          });
          return (
            subject && {
              campusId: subject.campusId,
              groupIds: subject.memberships.map(({ groupId }) => groupId),
            }
          );
        },
        resolve: (id, at) => access.resolve(id, at),
      }),
  };
}
export type AccessUseCases = ReturnType<typeof createAccessUseCases>;
