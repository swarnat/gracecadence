import {
  rightsGainedThroughGroup,
  type GroupTransaction,
  type GroupTypeTransaction,
  type MembershipPeriods,
  type MembershipTransaction,
} from "@gemeinde/backend/groups";
import type { MeetingResourceBookings } from "@gemeinde/contracts/resources";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { personWhere, type Actor } from "../../access";
import type { Auth } from "../../auth";
import { activeMemberships } from "../../primitives";
import type { PlaceAssignment } from "../../registrations-use-cases";
import type { RoutineEvents } from "../../routines-use-cases";

const idOnly = { id: true } as const;
export const includeType = {
  type: { include: { roles: { orderBy: { name: "asc" as const } } } },
} as const;
export type GroupType = Prisma.GroupTypeGetPayload<{
  include: { roles: true };
}>;
export type Group = Prisma.GroupGetPayload<{ include: typeof includeType }>;
export type Member = Prisma.MembershipGetPayload<{
  include: { person: true; role: true };
}>;

export function types(
  tx: Prisma.TransactionClient,
): GroupTypeTransaction<GroupType> {
  return {
    load: (id) =>
      tx.groupType.findUnique({ where: { id }, select: { purpose: true } }),
    async inUse(typeId) {
      return !!(await tx.group.findFirst({
        where: { typeId },
        select: idOnly,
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

export function groups(
  tx: Prisma.TransactionClient,
  {
    assignPlaces,
    bookings,
  }: { assignPlaces: PlaceAssignment; bookings: MeetingResourceBookings },
): GroupTransaction<Group> {
  return {
    load: (id) => tx.group.findUnique({ where: { id } }),
    async campusExists(id) {
      return !!(await tx.campus.findFirst({
        where: { id, archivedAt: null },
        select: idOnly,
      }));
    },
    async inUse(id) {
      return !!(
        (await tx.membership.findFirst({
          where: { groupId: id },
          select: idOnly,
        })) ||
        (await tx.grant.findFirst({
          where: { recipientId: id },
          select: idOnly,
        })) ||
        (await tx.service.findFirst({
          where: { teamId: id },
          select: idOnly,
        })) ||
        (await tx.offer.findUnique({
          where: { groupId: id },
          select: idOnly,
        })) ||
        (await tx.post.findFirst({
          where: { groupId: id },
          select: idOnly,
        })) ||
        (await tx.image.findFirst({
          where: { groupId: id },
          select: idOnly,
        })) ||
        (await tx.wikiArea.findFirst({
          where: { groupId: id },
          select: idOnly,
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
    releaseResources: bookings.cancelGroup,
    assignPlaces: (groupId) => assignPlaces({ groupId }),
  };
}

/** The actor must already reach the person through every right the group grants. */
export async function canAddPerson(
  tx: Prisma.TransactionClient,
  actor: Actor,
  id: string,
  groupId: string,
) {
  const gained = rightsGainedThroughGroup(actor.rights, groupId);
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
    select: idOnly,
  }));
}

export function membershipPeriods(
  tx: Prisma.TransactionClient,
  startRoutines: RoutineEvents,
): MembershipPeriods<Member> {
  return {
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
    announceState: (change) =>
      startRoutines({
        ...change,
        name: "membership.state-changed.v1",
        eventId: randomUUID(),
      }),
    create: (groupId, data) =>
      tx.membership.create({
        data: { groupId, ...data },
        include: { person: true, role: true },
      }),
  };
}

export function memberships(
  tx: Prisma.TransactionClient,
  actor: Actor,
  {
    auth,
    assignPlaces,
    startRoutines,
  }: {
    auth: Auth;
    assignPlaces: PlaceAssignment;
    startRoutines: RoutineEvents;
  },
): MembershipTransaction<Member> {
  return {
    ...membershipPeriods(tx, startRoutines),
    assignPlaces: (groupId) => assignPlaces({ groupId }),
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
        select: idOnly,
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
        select: idOnly,
      }));
    },
    canAddPerson: (id, groupId) => canAddPerson(tx, actor, id, groupId),
    async roleBelongsToType(id, typeId) {
      return !!(await tx.groupRole.findFirst({
        where: { id, typeId },
        select: idOnly,
      }));
    },
    requiresAccessVerification: (personId) =>
      auth.requiresAccessVerification(personId),
    revokeDelegatedInvitations: (personId) =>
      auth.changeIdentityInTransaction({
        name: "accounts.revoke-invitations.v1",
        personId,
        delegatedOnly: true,
      }),
  };
}
