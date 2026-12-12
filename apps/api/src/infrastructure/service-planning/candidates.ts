import {
  compareAvailability,
  countWorkload,
  listAssignmentCandidates,
  serviceCapabilities,
  workloadWindow,
} from "@gemeinde/backend/service-planning";
import type { Prisma } from "@prisma/client";
import { eventWhere, principal, type Actor } from "../../access";
import type { DatabaseReadClient } from "../../database";
import { absentPeople } from "./absences";
import { activeEvents, eventTarget } from "../../event-view";
import { personLabel } from "../../primitives";
import {
  candidateFilter,
  findAssignablePosition,
} from "../../service-planning-store";

type Position = NonNullable<Awaited<ReturnType<typeof findAssignablePosition>>>;
type Period = { startsAt: Date; endsAt: Date };
type Read = DatabaseReadClient;

/** Services of events the actor may see, either reading or assigning. */
function visibleAssignments(
  actor: Actor,
  appointment: Prisma.AppointmentWhereInput,
): Prisma.PositionWhereInput {
  return {
    archivedAt: null,
    event: {
      AND: [activeEvents, eventWhere(actor, "service.read", "service.assign")],
      appointment,
    },
  };
}

/** People who already serve at an overlapping, visible event. */
async function busyPeople(
  read: Read,
  actor: Actor,
  personIds: string[],
  period: Period,
) {
  const overlaps = await read.assignmentAttempt.findMany({
    where: {
      personId: { in: personIds },
      supersededAt: null,
      OR: [
        { state: { in: ["ACCEPTED", "SWAP_PENDING"] } },
        { state: "REQUESTED", expiresAt: { gt: new Date() } },
      ],
      position: visibleAssignments(actor, {
        startsAt: { lt: period.endsAt },
        endsAt: { gt: period.startsAt },
      }),
    },
    distinct: ["personId"],
    select: { personId: true },
  });
  return new Set(overlaps.map(({ personId }) => personId));
}

/** Accepted services that count for the workload of the candidates. */
async function acceptedServices(
  read: Read,
  actor: Actor,
  personIds: string[],
  window: ReturnType<typeof workloadWindow>,
) {
  const rows = await read.assignmentAttempt.findMany({
    where: {
      personId: { in: personIds },
      state: "ACCEPTED",
      supersededAt: null,
      position: visibleAssignments(actor, {
        archivedAt: null,
        OR: [
          { startsAt: { gte: window.recent.from, lt: window.recent.to } },
          {
            startsAt: { gte: window.monthRange.from, lt: window.monthRange.to },
          },
        ],
      }),
    },
    select: {
      personId: true,
      position: {
        select: {
          serviceId: true,
          event: { select: { appointment: { select: { startsAt: true } } } },
        },
      },
    },
  });
  return rows.map(({ personId, position }) => ({
    personId,
    serviceId: position.serviceId,
    startsAt: position.event.appointment.startsAt,
  }));
}

/** The candidates for a position with overlap, absence, wishes and workload. */
async function listCandidates(read: Read, actor: Actor, position: Position) {
  const people = await read.person.findMany({
    where: candidateFilter(position),
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
  if (!people.length) return [];
  const appointment = position.event.appointment;
  const personIds = people.map(({ id }) => id);
  const window = workloadWindow(appointment.startsAt, new Date());
  const [busy, absent, preferences, accepted] = await Promise.all([
    busyPeople(read, actor, personIds, appointment),
    absentPeople(read, personIds, appointment),
    read.servicePreference.findMany({
      where: { personId: { in: personIds }, serviceId: position.serviceId },
    }),
    acceptedServices(read, actor, personIds, window),
  ]);
  const wishes = new Map(preferences.map((row) => [row.personId, row]));
  const workload = countWorkload(accepted, position.serviceId, window);
  return people
    .map((person) => {
      const monthlyLimit = wishes.get(person.id)?.monthlyLimit ?? null;
      return {
        ...personLabel(person),
        hasOverlap: busy.has(person.id),
        absent: absent.has(person.id),
        preference: wishes.get(person.id)?.preference ?? null,
        monthlyLimit,
        ...workload(person.id, monthlyLimit),
      };
    })
    .sort(compareAvailability);
}

export function assignmentCandidates(
  read: Read,
  actor: Actor,
  positionId: string,
) {
  const can = serviceCapabilities(principal(actor));
  return listAssignmentCandidates(
    { name: "service-assignments.list-candidates.v1", positionId },
    {
      async load(id) {
        const position = await findAssignablePosition(read, id);
        return (
          position && {
            ...position,
            startsAt: position.event.appointment.startsAt,
            canAssign: can.canAssign(eventTarget(position.event)),
          }
        );
      },
      list: (position) => listCandidates(read, actor, position),
      now: () => new Date(),
    },
  );
}
