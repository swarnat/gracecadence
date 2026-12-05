import type { AssignmentChangePreview } from "@gemeinde/contracts/service-planning";
import type { Database } from "../../database";
import { activeEvents } from "../../event-view";
import {
  activeMemberships,
  dateObject,
  dayOf,
  personLabel,
} from "../../primitives";
import { activeAssignmentStates } from "../../service-assignment-record";

export function createAssignmentChangePreview(
  db: Database,
): AssignmentChangePreview {
  const tx = db.readClient("service-planning");
  return {
    async list(eventId) {
      const rows = await tx.assignmentAttempt.findMany({
        where: {
          state: { in: [...activeAssignmentStates] },
          supersededAt: null,
          person: { archivedAt: null },
          position: { eventId, archivedAt: null },
        },
        select: {
          personId: true,
          position: {
            select: { state: true, service: { select: { name: true } } },
          },
        },
      });
      return rows.map(({ personId, position }) => ({
        personId,
        service: position.service.name,
        state: position.state,
      }));
    },
    async people(ids, eventId, period, visible) {
      const people = await tx.person.findMany({
        where: { id: { in: ids }, archivedAt: null },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          campusId: true,
          memberships: {
            where: { ...activeMemberships(), group: { state: "ACTIVE" } },
            select: { groupId: true },
          },
        },
      });
      const permitted = people.filter(({ campusId, memberships }) =>
        visible({
          campusId,
          groupIds: memberships.map(({ groupId }) => groupId),
        }),
      );
      const personIds = permitted.map(({ id }) => id);
      if (!personIds.length) return new Map();
      const [absences, overlaps] = await Promise.all([
        tx.absence.findMany({
          where: {
            personId: { in: personIds },
            archivedAt: null,
            from: { lte: dateObject(dayOf(new Date(+period.endsAt - 1))) },
            through: { gte: dateObject(dayOf(period.startsAt)) },
          },
          select: { personId: true },
        }),
        tx.assignmentAttempt.findMany({
          where: {
            personId: { in: personIds },
            supersededAt: null,
            state: { in: [...activeAssignmentStates] },
            position: {
              archivedAt: null,
              eventId: { not: eventId },
              event: {
                ...activeEvents,
                appointment: {
                  archivedAt: null,
                  startsAt: { lt: period.endsAt },
                  endsAt: { gt: period.startsAt },
                },
              },
            },
          },
          select: { personId: true },
        }),
      ]);
      const absent = new Set(absences.map(({ personId }) => personId));
      const overlap = new Set(overlaps.map(({ personId }) => personId));
      return new Map(
        permitted.map((person) => [
          person.id,
          {
            person: personLabel(person),
            absent: absent.has(person.id),
            overlap: overlap.has(person.id),
          },
        ]),
      );
    },
  };
}
