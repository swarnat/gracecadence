import type { AssignmentChangePreview } from "@gemeinde/contracts/service-planning";
import type { Database, DatabaseReadClient } from "../../database";
import { absentPeople } from "./absences";
import { activeEvents } from "../../event-view";
import { activeMemberships, personLabel } from "../../primitives";
import { activeAssignmentStates } from "../../service-assignment-record";

type Read = DatabaseReadClient;
type Period = { startsAt: Date; endsAt: Date };
type Visible = Parameters<AssignmentChangePreview["people"]>[3];

async function listAssignments(read: Read, eventId: string) {
  const rows = await read.assignmentAttempt.findMany({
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
}

/** The people among `ids` whose details the actor may see. */
async function visiblePeople(read: Read, ids: string[], visible: Visible) {
  const people = await read.person.findMany({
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
  return people.filter(({ campusId, memberships }) =>
    visible({ campusId, groupIds: memberships.map(({ groupId }) => groupId) }),
  );
}

/** People with an active service at another event in the period. */
async function busyElsewhere(
  read: Read,
  personIds: string[],
  eventId: string,
  period: Period,
) {
  const overlaps = await read.assignmentAttempt.findMany({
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
  });
  return new Set(overlaps.map(({ personId }) => personId));
}

export function createAssignmentChangePreview(
  db: Database,
): AssignmentChangePreview {
  const read = db.readClient("service-planning");
  return {
    list: (eventId) => listAssignments(read, eventId),
    async people(ids, eventId, period, visible) {
      const permitted = await visiblePeople(read, ids, visible);
      const personIds = permitted.map(({ id }) => id);
      if (!personIds.length) return new Map();
      const [absent, overlap] = await Promise.all([
        absentPeople(read, personIds, period),
        busyElsewhere(read, personIds, eventId, period),
      ]);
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
