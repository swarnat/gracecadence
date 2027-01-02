import type { EventTransaction } from "@gemeinde/backend/events";
import { outboxEvents } from "@gemeinde/contracts/events";
import type { AgendaChangeTasks } from "@gemeinde/contracts/agenda";
import type { EventResourceBookings } from "@gemeinde/contracts/resources";
import type { Prisma } from "@prisma/client";
import {
  activeEvents,
  eventInclude,
  eventTarget,
  type EventRow,
} from "../../event-view";
import type { EventAssignmentReconciliation } from "../../service-planning-command";
import { endPublication } from "./publication";
import type { QueueScheduleNotice } from "./schedule-notice";

type Tx = Pick<
  Prisma.TransactionClient,
  | "event"
  | "appointment"
  | "eventGroup"
  | "venue"
  | "changeNotice"
  | "eventOutbox"
  | "eventPublication"
>;
type Schedule = Parameters<EventTransaction<EventRow>["recordChange"]>[2];

/** Collaborators of an event write besides the transaction. */
interface EventTransactionContext {
  readonly reconcileAssignments: EventAssignmentReconciliation;
  readonly queueScheduleNotice: QueueScheduleNotice;
  readonly bookings: EventResourceBookings;
  readonly tasks: AgendaChangeTasks;
  readonly requestedById: string | null;
}

async function loadEvent(tx: Tx, eventId: string) {
  const event = await tx.event.findFirst({
    where: { id: eventId, ...activeEvents },
    include: eventInclude,
  });
  if (!event) return null;
  return {
    event,
    target: eventTarget(event),
    schedule: event.appointment,
    revision: event.appointment.revision,
    series: event.appointment.seriesId !== null,
  };
}

async function updateEvent(
  tx: Tx,
  ...[event, schedule, moved]: Parameters<EventTransaction<EventRow>["update"]>
) {
  const titleChanged = schedule.title !== event.appointment.title;
  const appointment = await tx.appointment.update({
    where: { id: event.appointmentId },
    data: {
      ...schedule,
      scheduleVersion: moved ? { increment: 1 } : undefined,
      revision: moved || titleChanged ? { increment: 1 } : undefined,
    },
    include: eventInclude.appointment.include,
  });
  return { ...event, appointment };
}

async function extraRecipients(
  context: EventTransactionContext,
  eventId: string,
) {
  const [agenda, requester] = await Promise.all([
    context.tasks(eventId),
    context.bookings.participants(eventId),
  ]);
  return [
    ...requester,
    ...agenda.flatMap(({ personId, email }) =>
      email ? [{ personId, email }] : [],
    ),
  ];
}

const serializeSchedule = ({ title, startsAt, endsAt, venueId }: Schedule) => ({
  title,
  venueId,
  startsAt: startsAt.toISOString(),
  endsAt: endsAt.toISOString(),
});

/** Stores the change notice and the outbox event that announces it. */
async function recordChange(
  tx: Tx,
  ...[event, previous, next, reconfirm]: Parameters<
    EventTransaction<EventRow>["recordChange"]
  >
) {
  const { archivedAt } = event.appointment;
  const notice = await tx.changeNotice.create({
    data: {
      eventId: event.id,
      revision: event.appointment.revision,
      previous: serializeSchedule(previous),
      next: {
        ...serializeSchedule(next),
        ...(archivedAt && { archivedAt: archivedAt.toISOString() }),
      },
      reconfirm,
    },
  });
  await tx.eventOutbox.create({
    data: {
      eventId: event.id,
      revision: notice.revision,
      name: outboxEvents.appointmentRescheduled,
      payload: {
        changeNoticeId: notice.id,
        appointmentId: event.appointmentId,
        canceled: !!archivedAt,
        reconfirm,
      },
    },
  });
}

/** Group, venue and event writes of the event commands. */
function eventRecords(tx: Tx, context: EventTransactionContext) {
  return {
    async loadGroup(eventGroupId: string) {
      const group = await tx.eventGroup.findFirst({
        where: { id: eventGroupId, archivedAt: null },
        select: { campusId: true },
      });
      return group && { eventGroupId, campusId: group.campusId };
    },
    loadEvent: (eventId: string) => loadEvent(tx, eventId),
    async venueAvailable(venueId: string, campusId: string) {
      return !!(await tx.venue.findFirst({
        where: { id: venueId, campusId, archivedAt: null },
        select: { id: true },
      }));
    },
    async create(
      ...[eventGroupId, schedule]: Parameters<
        EventTransaction<EventRow>["create"]
      >
    ) {
      const appointment = await tx.appointment.create({ data: schedule });
      const event = await tx.event.create({
        data: { appointmentId: appointment.id, eventGroupId },
        include: eventInclude,
      });
      await context.bookings.create(event.id, schedule, context.requestedById);
      return event;
    },
    async archive(
      ...[event, archivedAt, publicly]: Parameters<
        EventTransaction<EventRow>["archive"]
      >
    ) {
      await endPublication(
        tx,
        event.id,
        publicly === "CANCELED" ? archivedAt : null,
      );
      await context.bookings.cancel(event.id);
      await tx.event.update({ where: { id: event.id }, data: { archivedAt } });
      await tx.appointment.update({
        where: { id: event.appointmentId },
        data: { archivedAt },
      });
    },
  };
}

export function eventTransaction(
  tx: Tx,
  context: EventTransactionContext,
): EventTransaction<EventRow> {
  const { reconcileAssignments, bookings, requestedById } = context;
  return {
    ...eventRecords(tx, context),
    update: (...args) => updateEvent(tx, ...args),
    async cancelServiceAssignments(eventId, now) {
      const { changedPeople } = await reconcileAssignments({
        name: "service-assignments.cancel-event.v1",
        eventId,
        now,
      });
      return changedPeople;
    },
    reconcileServiceAssignments: (eventId, startsAt, now, reconfirm) =>
      reconcileAssignments({
        name: "service-assignments.reconcile-event-schedule.v1",
        eventId,
        startsAt,
        now,
        reconfirm,
      }),
    moveBookings: (eventId, schedule) =>
      bookings.move(eventId, schedule, requestedById),
    extraRecipients: (eventId) => extraRecipients(context, eventId),
    recordChange: (...args) => recordChange(tx, ...args),
    queueScheduleNotice: context.queueScheduleNotice,
  };
}
