import { recurrenceInput } from "@gemeinde/contracts/events";
import type { DatabaseReadClient } from "./database";
import { calendarPeriod } from "@gemeinde/backend/events";
import type { Prisma } from "@prisma/client";
import {
  allows,
  eventDataVisibility,
  eventVisibility,
  type Actor,
} from "./access";
import { personLabel } from "./primitives";

export const eventScheduleInclude = {
  appointment: { include: { venue: true } },
  eventGroup: true,
} as const;
export const eventInclude = {
  ...eventScheduleInclude,
  appointment: {
    include: {
      ...eventScheduleInclude.appointment.include,
      series: { select: { rule: true } },
    },
  },
} as const;
export type EventRow = Prisma.EventGetPayload<{ include: typeof eventInclude }>;
export const eventTarget = (
  event: Pick<EventRow, "eventGroupId" | "eventGroup">,
) => ({
  eventGroupId: event.eventGroupId,
  campusId: event.eventGroup.campusId,
});
export const activeEvents = {
  archivedAt: null,
  appointment: { archivedAt: null },
  eventGroup: { archivedAt: null },
};

export function serializeEventGroup(
  actor: Actor,
  group: EventRow["eventGroup"],
) {
  const target = { eventGroupId: group.id, campusId: group.campusId };
  return {
    ...group,
    canEdit: allows(actor.rights, "event.edit", target),
    canCalendarEdit: allows(actor.rights, "calendar.edit", target),
    canAssign: allows(actor.rights, "service.assign", target),
  };
}

export function serializeEvent(actor: Actor, event: EventRow) {
  const target = eventTarget(event);
  const canOpen = eventVisibility.some((rule) =>
    allows(actor.rights, rule, target),
  );
  return {
    ...event,
    appointment: {
      ...event.appointment,
      recurrenceRule: event.appointment.series
        ? recurrenceInput.parse(event.appointment.series.rule)
        : undefined,
    },
    eventGroup: serializeEventGroup(actor, event.eventGroup),
    canEdit: allows(actor.rights, "event.edit", target),
    canSeriesEdit: allows(actor.rights, "calendar.edit", target),
    canAssign: allows(actor.rights, "service.assign", target),
    canOpen,
    canReadData:
      canOpen &&
      (allows(actor.rights, "settings.manage") ||
        eventDataVisibility.some((rule) => allows(actor.rights, rule, target))),
    canReadServices:
      allows(actor.rights, "service.read", target) ||
      allows(actor.rights, "service.assign", target),
  };
}

export function appointmentOverlap({ from, to }: { from: Date; to: Date }) {
  return { archivedAt: null, startsAt: { lt: to }, endsAt: { gt: from } };
}

export function eventPeriod(query: { from: string; to: string }) {
  return appointmentOverlap(calendarPeriod(query));
}

const serviceInclude = { category: true };
export async function withPositions(
  db: DatabaseReadClient,
  info: ReturnType<typeof serializeEvent>,
) {
  const positions = info.canReadServices
    ? await db.position.findMany({
        where: { eventId: info.id, archivedAt: null },
        orderBy: [{ service: { name: "asc" } }, { number: "asc" }],
        include: {
          service: { include: serviceInclude },
          attempts: {
            include: { person: true },
            orderBy: [{ requestedAt: "asc" }, { id: "asc" }],
          },
          swaps: {
            orderBy: { createdAt: "asc" },
            select: {
              id: true,
              status: true,
              createdAt: true,
              decidedAt: true,
            },
          },
        },
      })
    : [];
  return {
    ...info,
    positions: positions.map((position) => ({
      ...position,
      attempts: position.attempts.map(
        ({ id, person, state, requestedAt, answeredAt, remindedAt }) => ({
          id,
          person: personLabel(person),
          state,
          requestedAt,
          answeredAt,
          remindedAt,
        }),
      ),
    })),
  };
}
