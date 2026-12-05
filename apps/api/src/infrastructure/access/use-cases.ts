import {
  changeAccessGrant,
  changeRoleBundle,
  explainAccess,
  listAccessGrants,
  listRoleBundles,
  type AccessActor,
  type BundleTransaction,
  type GrantTransaction,
} from "@gemeinde/backend/access";
import { permissionEntry } from "@gemeinde/contracts/access";
import type { Bundle, Grant, Prisma } from "@prisma/client";
import { allows, type Access, type Actor } from "../../access";
import type { AccessUseCases } from "../../access-use-cases";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import { activeMemberships } from "../../primitives";
import { verifyWriteActor } from "../../security";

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

export function createAccessUseCases(
  db: Database,
  auth: Auth,
  access: Access,
): AccessUseCases {
  function port<Tx>(
    actor: Actor,
    transaction: (tx: Prisma.TransactionClient) => Tx,
  ) {
    return {
      now: () => new Date(),
      inTransaction<T>(work: (tx: Tx) => Promise<T>) {
        return db.writeOwned(
          "access",
          actor.personId,
          (tx) => access.preserveAccessManagers(() => work(transaction(tx))),
          verifyWriteActor(auth, access, actor),
        );
      },
    };
  }
  const accessActor = (actor: Actor): AccessActor => ({
    simulation: actor.simulation,
    canManage: allows(actor.rights, "access.manage"),
    canExplain: allows(actor.rights, "access.simulate"),
  });
  return {
    changeBundle: (actor, request) =>
      changeRoleBundle<Bundle>(
        request,
        accessActor(actor),
        port(actor, bundles),
      ),
    changeGrant: (actor, request) =>
      changeAccessGrant<Grant>(
        request,
        accessActor(actor),
        port(actor, grants),
      ),
    listBundles: (actor) =>
      listRoleBundles(
        { name: "role-bundles.list.v1" },
        accessActor(actor),
        () =>
          db.readClient("access").bundle.findMany({ orderBy: { name: "asc" } }),
      ),
    listGrants: (actor) =>
      listAccessGrants(
        { name: "access-grants.list.v1" },
        accessActor(actor),
        () =>
          db
            .readClient("access")
            .grant.findMany({ orderBy: { createdAt: "desc" } }),
      ),
    explain: (actor, request) =>
      explainAccess(request, accessActor(actor), {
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
