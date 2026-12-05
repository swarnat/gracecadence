import {
  listGroupTypes,
  listMemberships,
  listVisibleGroups,
  recordMembership,
  saveGroup,
  saveGroupType,
  type GroupTransaction,
  type GroupsActor,
  type GroupTypeTransaction,
  type MembershipTransaction,
} from "@gemeinde/backend/groups";
import { permissions } from "@gemeinde/shared";
import type { Prisma } from "@prisma/client";
import {
  allows,
  groupWhere,
  personWhere,
  type Access,
  type Actor,
} from "../../access";
import type { AuditReads } from "../../audit-reads";
import type { Auth } from "../../auth";
import type { Database, DatabaseReadClient } from "../../database";
import type { GroupsUseCases } from "../../groups-use-cases";
import {
  activeMemberships,
  berlinDayEnd,
  dateLabel,
  dateObject,
  dayOf,
  personLabel,
} from "../../primitives";
import { verifyWriteActor } from "../../security";

const includeType = {
  type: { include: { roles: { orderBy: { name: "asc" as const } } } },
} as const;
type GroupType = Prisma.GroupTypeGetPayload<{ include: { roles: true } }>;
type Group = Prisma.GroupGetPayload<{ include: typeof includeType }>;
type Member = Prisma.MembershipGetPayload<{
  include: { person: true; role: true };
}>;

function types(tx: Prisma.TransactionClient): GroupTypeTransaction<GroupType> {
  return {
    load: (id) =>
      tx.groupType.findUnique({ where: { id }, select: { purpose: true } }),
    async inUse(typeId) {
      return !!(await tx.group.findFirst({
        where: { typeId },
        select: { id: true },
      }));
    },
    create: (data) => tx.groupType.create({ data }),
    async update(id, data) {
      await tx.groupType.update({ where: { id }, data });
    },
    async ensureRole(typeId, name) {
      await tx.groupRole.upsert({
        where: { typeId_name: { typeId, name } },
        update: {},
        create: { typeId, name },
      });
    },
    result: (id) =>
      tx.groupType.findUniqueOrThrow({
        where: { id },
        include: { roles: true },
      }),
  };
}

function groups(tx: Prisma.TransactionClient): GroupTransaction<Group> {
  return {
    load: (id) => tx.group.findUnique({ where: { id } }),
    async campusExists(id) {
      return !!(await tx.campus.findFirst({
        where: { id, archivedAt: null },
        select: { id: true },
      }));
    },
    async inUse(id) {
      return !!(
        (await tx.membership.findFirst({
          where: { groupId: id },
          select: { id: true },
        })) ||
        (await tx.grant.findFirst({
          where: { recipientId: id },
          select: { id: true },
        })) ||
        (await tx.service.findFirst({
          where: { teamId: id },
          select: { id: true },
        }))
      );
    },
    loadType: (id) =>
      tx.groupType.findUnique({ where: { id }, select: { purpose: true } }),
    create: (data) => tx.group.create({ data, include: includeType }),
    update: (id, data) =>
      tx.group.update({
        where: { id },
        data: {
          ...data,
          campusId: data.campusId ?? null,
          parentId: data.parentId ?? null,
        },
        include: includeType,
      }),
    async recordState(groupId, state, from) {
      await tx.groupStateChange.create({ data: { groupId, state, from } });
    },
  };
}

function memberships(
  tx: Prisma.TransactionClient,
  actor: Actor,
  auth: Auth,
): MembershipTransaction<Member> {
  return {
    async loadGroup(id) {
      const group = await tx.group.findUnique({
        where: { id },
        include: { type: true },
      });
      return group && { ...group, purpose: group.type.purpose };
    },
    async personExists(id) {
      return !!(await tx.person.findFirst({
        where: { id, archivedAt: null },
        select: { id: true },
      }));
    },
    async hasCurrentMembership(groupId, personId) {
      return !!(await tx.membership.findFirst({
        where: {
          ...activeMemberships(),
          groupId,
          personId,
          state: { in: ["ACTIVE", "PENDING"] },
        },
        select: { id: true },
      }));
    },
    async canAddPerson(id, groupId) {
      const gained = actor.rights.filter(
        ({ permission, scope, level }) =>
          (permission.startsWith("person.") || permission === "mail.send") &&
          level >= permissions[permission].level &&
          scope.kind === "GROUP" &&
          scope.id === groupId,
      );
      return !!(await tx.person.findFirst({
        where: {
          id,
          AND: [
            personWhere(actor),
            ...gained.map(({ permission, level }) =>
              personWhere(actor, permission, level),
            ),
          ],
        },
        select: { id: true },
      }));
    },
    async roleBelongsToType(id, typeId) {
      return !!(await tx.groupRole.findFirst({
        where: { id, typeId },
        select: { id: true },
      }));
    },
    periods: (groupId, personId) =>
      tx.membership.findMany({
        where: { groupId, personId, archivedAt: null },
        orderBy: { validFrom: "asc" },
        select: {
          id: true,
          validFrom: true,
          validTo: true,
          roleId: true,
          state: true,
        },
      }),
    async archivePeriod(id, archivedAt) {
      await tx.membership.update({ where: { id }, data: { archivedAt } });
    },
    async endPeriod(id, validTo) {
      await tx.membership.update({ where: { id }, data: { validTo } });
    },
    requiresAccessVerification: (personId) =>
      auth.requiresAccessVerification(personId),
    revokeDelegatedInvitations: (personId) =>
      auth.changeIdentityInTransaction({
        name: "accounts.revoke-invitations.v1",
        personId,
        delegatedOnly: true,
      }),
    create: (groupId, data) =>
      tx.membership.create({
        data: { groupId, ...data },
        include: { person: true, role: true },
      }),
  };
}

function member(record: Member) {
  return {
    id: record.id,
    personId: record.personId,
    roleId: record.roleId,
    role: record.role,
    state: record.state,
    validFrom: dateLabel(record.validFrom),
    validTo: record.validTo ? dateLabel(record.validTo) : null,
    person: personLabel(record.person),
  };
}

function membershipReader(
  db: DatabaseReadClient,
  audit: AuditReads,
  actor: Actor,
) {
  return {
    load: (id: string) =>
      db.group.findUnique({
        where: { id },
        select: {
          id: true,
          campusId: true,
          type: { select: { purpose: true } },
        },
      }),
    async list(
      groupId: string,
      { at, history }: { at?: string; history: boolean },
    ) {
      const where = history ? { archivedAt: null } : activeMemberships(at);
      const historicAt =
        !history && at && at < dayOf() ? berlinDayEnd(at) : null;
      const members = await db.membership.findMany({
        where: {
          groupId,
          ...where,
          person: history || historicAt ? undefined : { archivedAt: null },
        },
        include: { person: true, role: true },
        orderBy: [
          { person: { lastName: "asc" } },
          { person: { firstName: "asc" } },
          { validFrom: "desc" },
        ],
      });
      const archived = historicAt
        ? await audit.archivedPeopleAt(
            members.map((membership) => membership.person),
            historicAt,
          )
        : new Set<string>();
      return members
        .filter(({ personId }) => !archived.has(personId))
        .filter(
          ({ person }) =>
            !person.archivedAt ||
            allows(actor.rights, "person.archive", {
              campusId: person.campusId,
              groupIds: historicAt ? [groupId] : [],
            }),
        )
        .map(member);
    },
  };
}

export function createGroupsUseCases(
  db: Database,
  auth: Auth,
  access: Access,
  audit: AuditReads,
): GroupsUseCases {
  function port<Tx>(
    actor: Actor,
    transaction: (tx: Prisma.TransactionClient) => Tx,
    protect?: string[],
  ) {
    return {
      now: () => new Date(),
      today: () => dateObject(dayOf()),
      inTransaction<T>(work: (tx: Tx) => Promise<T>) {
        return db.writeOwned(
          "groups",
          actor.personId,
          (tx) =>
            protect
              ? access.preserveAccessManagers(
                  () => work(transaction(tx)),
                  protect,
                )
              : work(transaction(tx)),
          verifyWriteActor(auth, access, actor),
        );
      },
    };
  }

  const groupActor = (actor: Actor): GroupsActor => ({
    simulation: actor.simulation,
    allows: (permission, target) => allows(actor.rights, permission, target),
  });
  return {
    saveType: (actor, command) =>
      saveGroupType<GroupType>(command, groupActor(actor), port(actor, types)),
    saveGroup: (actor, command) =>
      saveGroup<Group>(command, groupActor(actor), port(actor, groups, [])),
    async recordMembership(actor, command) {
      return member(
        await recordMembership<Member>(
          command,
          groupActor(actor),
          port(actor, (tx) => memberships(tx, actor, auth), [
            command.input.validFrom,
            ...(command.input.validTo ? [command.input.validTo] : []),
          ]),
        ),
      );
    },
    listTypes: (actor) =>
      listGroupTypes({ name: "group-types.list.v1" }, groupActor(actor), () =>
        db.readClient("groups").groupType.findMany({
          include: { roles: { orderBy: { name: "asc" } } },
          orderBy: { name: "asc" },
        }),
      ),
    listGroups: (actor) =>
      listVisibleGroups(
        { name: "groups.list-visible.v1" },
        groupActor(actor),
        () =>
          db.readClient("groups").group.findMany({
            where: groupWhere(actor, "group.read"),
            include: includeType,
            orderBy: { name: "asc" },
          }),
      ),
    listMembers: (actor, groupId, at) =>
      listMemberships(
        { name: "memberships.list-at-date.v1", groupId, at },
        groupActor(actor),
        membershipReader(db.readClient("groups"), audit, actor),
      ),
    listHistory: (actor, groupId) =>
      listMemberships(
        { name: "memberships.list-history.v1", groupId },
        groupActor(actor),
        membershipReader(db.readClient("groups"), audit, actor),
      ),
  };
}
