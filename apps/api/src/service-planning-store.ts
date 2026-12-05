import type { DatabaseReadClient } from "./database";
import type { Prisma } from "@prisma/client";
import { activeEvents, eventScheduleInclude } from "./event-view";
import { activeMemberships, dayOf } from "./primitives";
import { activeAssignmentStates } from "./service-assignment-record";

export const teamForCampus = (campusId: string): Prisma.GroupWhereInput => ({
  state: "ACTIVE",
  type: { purpose: "TEAM" },
  OR: [{ campusId: null }, { campusId }],
});
export const serviceForCampus = (
  campusId: string,
): Prisma.ServiceWhereInput => ({
  archivedAt: null,
  category: { archivedAt: null },
  team: teamForCampus(campusId),
});
export function findAssignablePosition(db: DatabaseReadClient, id: string) {
  return db.position.findFirst({
    where: { id, archivedAt: null, event: activeEvents },
    include: {
      service: { select: { name: true } },
      event: { include: eventScheduleInclude },
    },
  });
}

export function eligibleMembership(
  position: Pick<
    NonNullable<Awaited<ReturnType<typeof findAssignablePosition>>>,
    "serviceId" | "event"
  >,
): Prisma.MembershipWhereInput {
  return {
    ...activeMemberships(dayOf(position.event.appointment.startsAt)),
    group: {
      services: {
        some: {
          id: position.serviceId,
          ...serviceForCampus(position.event.eventGroup.campusId),
        },
      },
    },
  };
}

export function candidateFilter(
  position: NonNullable<Awaited<ReturnType<typeof findAssignablePosition>>>,
): Prisma.PersonWhereInput {
  return {
    archivedAt: null,
    email: { not: null },
    attempts: {
      none: {
        supersededAt: null,
        state: { in: [...activeAssignmentStates] },
        position: {
          eventId: position.eventId,
          serviceId: position.serviceId,
          archivedAt: null,
        },
      },
    },
    memberships: {
      some: eligibleMembership(position),
    },
  };
}
