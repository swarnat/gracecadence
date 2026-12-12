import {
  archiveEvent,
  applyScheduleChange,
  createEvent,
  createSeries,
  scheduleMoved,
  updateSeries,
  updateEventSchedule,
  previewEventChange,
  type EventCommandPort,
  type EventTransaction,
  calendarEditor,
  eventEditor,
} from "@gemeinde/backend/events";
import { randomUUID } from "node:crypto";
import type { EventResourceBookings } from "@gemeinde/contracts/resources";
import type { EventTemplateEffects } from "@gemeinde/contracts/events";
import type { AgendaChangeTasks } from "@gemeinde/contracts/agenda";
import type { AssignmentChangePreview } from "@gemeinde/contracts/service-planning";
import { UseCaseError } from "@gemeinde/foundation";
import type { Prisma } from "@prisma/client";
import { allows, principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { AppConfig } from "../../config";
import type { Database } from "../../database";
import type { EventCommands } from "../../event-command";
import {
  activeEvents,
  eventInclude,
  eventTarget,
  serializeEvent,
  type EventRow,
} from "../../event-view";
import { describeAppointment, type Mail } from "../../mail";
import type { PersonalServiceUpdates } from "../../personal-service-updates";
import { verifyWriteActor } from "../../security";
import type { EventAssignmentReconciliation } from "../../service-planning-command";
import { seriesStore } from "./series";
import { scheduleCanceledMail, scheduleMail } from "../../mail-kinds";

function eventTransaction(
  tx: Pick<
    Prisma.TransactionClient,
    | "event"
    | "appointment"
    | "eventGroup"
    | "venue"
    | "changeNotice"
    | "eventOutbox"
  >,
  reconcileAssignments: EventAssignmentReconciliation,
  queueScheduleNotice: EventTransaction<EventRow>["queueScheduleNotice"],
  bookings: EventResourceBookings,
  requestedById: string | null,
  tasks: AgendaChangeTasks,
): EventTransaction<EventRow> {
  return {
    async loadGroup(eventGroupId) {
      const group = await tx.eventGroup.findFirst({
        where: { id: eventGroupId, archivedAt: null },
        select: { campusId: true },
      });
      return group && { eventGroupId, campusId: group.campusId };
    },
    async loadEvent(eventId) {
      const event = await tx.event.findFirst({
        where: { id: eventId, ...activeEvents },
        include: eventInclude,
      });
      return (
        event && {
          event,
          target: eventTarget(event),
          schedule: event.appointment,
          revision: event.appointment.revision,
          series: event.appointment.seriesId !== null,
        }
      );
    },
    async venueAvailable(venueId, campusId) {
      return !!(await tx.venue.findFirst({
        where: { id: venueId, campusId, archivedAt: null },
        select: { id: true },
      }));
    },
    async create(eventGroupId, schedule) {
      const appointment = await tx.appointment.create({ data: schedule });
      const event = await tx.event.create({
        data: { appointmentId: appointment.id, eventGroupId },
        include: eventInclude,
      });
      await bookings.create(event.id, schedule, requestedById);
      return event;
    },
    async update(event, schedule, moved) {
      const appointment = await tx.appointment.update({
        where: { id: event.appointmentId },
        data: {
          ...schedule,
          scheduleVersion: moved ? { increment: 1 } : undefined,
          revision:
            moved || schedule.title !== event.appointment.title
              ? { increment: 1 }
              : undefined,
        },
        include: eventInclude.appointment.include,
      });
      return { ...event, appointment };
    },
    async archive(event, archivedAt) {
      await bookings.cancel(event.id);
      await tx.event.update({ where: { id: event.id }, data: { archivedAt } });
      await tx.appointment.update({
        where: { id: event.appointmentId },
        data: { archivedAt },
      });
    },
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
    async extraRecipients(eventId) {
      const [agenda, requester] = await Promise.all([
        tasks(eventId),
        bookings.participants(eventId),
      ]);
      return [
        ...requester,
        ...agenda.flatMap(({ personId, email }) =>
          email ? [{ personId, email }] : [],
        ),
      ];
    },
    async recordChange(event, previous, next, reconfirm) {
      const serialize = ({
        title,
        startsAt,
        endsAt,
        venueId,
      }: typeof next) => ({
        title,
        venueId,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
      });
      const notice = await tx.changeNotice.create({
        data: {
          eventId: event.id,
          revision: event.appointment.revision,
          previous: serialize(previous),
          next: {
            ...serialize(next),
            ...(event.appointment.archivedAt && {
              archivedAt: event.appointment.archivedAt.toISOString(),
            }),
          },
          reconfirm,
        },
      });
      await tx.eventOutbox.create({
        data: {
          eventId: event.id,
          revision: notice.revision,
          name: "appointment.rescheduled.v1",
          payload: {
            changeNoticeId: notice.id,
            appointmentId: event.appointmentId,
            canceled: !!event.appointment.archivedAt,
            reconfirm,
          },
        },
      });
    },
    queueScheduleNotice,
  };
}

export function createEventCommands(
  db: Database,
  auth: Auth,
  access: Access,
  mail: Mail,
  config: AppConfig,
  updates: PersonalServiceUpdates,
  reconcileAssignments: EventAssignmentReconciliation,
  bookings: EventResourceBookings,
  templates: EventTemplateEffects,
  tasks: AgendaChangeTasks,
  assignmentPreview: AssignmentChangePreview,
): EventCommands {
  const queueScheduleNotice: EventTransaction<EventRow>["queueScheduleNotice"] =
    async ({ id, appointment }, { personId, email, reconfirmIds }) => {
      const answerLinks = reconfirmIds?.map((id) => mail.serviceLink(id));
      const canceled = !!appointment.archivedAt;
      await mail.enqueue(
        (canceled ? scheduleCanceledMail : scheduleMail).key({
          eventId: id,
          version: appointment.scheduleVersion,
          personId,
        }),
        {
          to: email,
          recipientId: personId,
          subject:
            (canceled ? "Termin abgesagt: " : "Termin geändert: ") +
            appointment.title,
          text:
            (canceled
              ? "Dieser Termin wurde abgesagt.\n\n"
              : "Dein Einsatz hat eine neue Zeit oder einen neuen Ort.\n\n") +
            describeAppointment(appointment) +
            "\n\n" +
            (answerLinks?.length
              ? "Bitte bestätige deinen Einsatz erneut.\n" +
                answerLinks.join("\n") +
                "\n\n"
              : "") +
            new URL("/meine-dienste", config.env.APP_URL).href,
        },
      );
    };
  const port = (actor: Actor): EventCommandPort<EventRow> => ({
    now: () => new Date(),
    inTransaction: (work) =>
      db.writeOwned(
        "events",
        actor.personId,
        (tx) =>
          work(
            eventTransaction(
              tx,
              reconcileAssignments,
              queueScheduleNotice,
              bookings,
              actor.personId,
              tasks,
            ),
          ),
        verifyWriteActor(auth, access, actor),
      ),
  });
  const updateSchedule: EventCommands["updateSchedule"] = async (
    actor,
    command,
  ) => {
    const { event, changedPeople } = await updateEventSchedule(
      command,
      eventEditor(principal(actor)),
      port(actor),
    );
    db.afterCommit(() => updates.publish(new Set(changedPeople)));
    return serializeEvent(actor, event);
  };

  return {
    async preview(actor, { eventId, schedule, scope, rule }) {
      const tx = db.readClient("events");
      const event = await tx.event.findFirst({
        where: { id: eventId, ...activeEvents },
        include: eventInclude,
      });
      if (!event)
        throw new UseCaseError("not_found", "Das Event wurde nicht gefunden.");
      const target = eventTarget(event);
      const editable = event.appointment.seriesId
        ? calendarEditor(principal(actor)).canEdit(target)
        : eventEditor(principal(actor)).canEdit(target);
      const validVenue =
        editable &&
        !!(await tx.venue.findFirst({
          where: {
            id: schedule.venueId,
            campusId: target.campusId,
            archivedAt:
              schedule.venueId === event.appointment.venueId ? undefined : null,
          },
          select: { id: true },
        }));
      const assess = (id: string, proposal: typeof schedule) =>
        previewEventChange(
          proposal,
          { id, revision: event.appointment.revision, editable, validVenue },
          {
            assignments: assignmentPreview,
            agenda: tasks,
            bookings: () =>
              bookings.preview(id, {
                ...proposal,
                startsAt: new Date(proposal.startsAt),
                endsAt: new Date(proposal.endsAt),
              }),
            visible: (target) => allows(actor.rights, "person.read", target, 1),
          },
        );
      if (
        !event.appointment.seriesId ||
        !scope ||
        scope === "single" ||
        !editable ||
        !validVenue
      )
        return assess(eventId, schedule);
      return db.readOwned("events", async (tx) => {
        const store = seriesStore(tx, bookings, templates, actor.personId);
        const plans: { id: string; schedule: typeof schedule }[] = [];
        const addPlan = (
          id: string,
          {
            title,
            venueId,
            startsAt,
            endsAt,
          }: { title: string; venueId: string; startsAt: Date; endsAt: Date },
        ) => {
          plans.push({
            id,
            schedule: {
              title,
              venueId,
              startsAt: startsAt.toISOString(),
              endsAt: endsAt.toISOString(),
            },
          });
        };
        await updateSeries(
          {
            occurrenceId: eventId,
            scope,
            schedule,
            rule,
            expectedRevision: event.appointment.revision,
          },
          calendarEditor(principal(actor)),
          {
            ...store,
            save: (data, id) =>
              Promise.resolve({ ...data, id: id ?? randomUUID() }),
            add: (_id, row) => {
              const id = randomUUID();
              addPlan(id, row);
              return Promise.resolve(id);
            },
            change: (row, next) => {
              if (scheduleMoved(row, next)) addPlan(row.id, next);
              return Promise.resolve();
            },
            archive: (row) => {
              addPlan(row.id, row);
              return Promise.resolve();
            },
            setOccurrenceSlot: () => Promise.resolve(),
            moveSkip: () => Promise.resolve(),
          },
          new Date(),
        );
        const result: Awaited<ReturnType<typeof assess>> = {
          revision: event.appointment.revision,
          assignments: [],
          tasks: [],
          bookings: [],
        };
        for (const plan of plans) {
          const impact = await assess(plan.id, plan.schedule);
          result.assignments.push(...impact.assignments);
          result.tasks.push(...impact.tasks);
          result.bookings.push(...impact.bookings);
        }
        return result;
      });
    },
    reschedule: (actor, { eventId, schedule, expectedRevision, reconfirm }) =>
      updateSchedule(actor, {
        name: "events.update-schedule.v1",
        eventId,
        input: schedule,
        expectedRevision,
        reconfirm,
      }),
    createSeries: (actor, { input }) =>
      db.writeOwned(
        "events",
        actor.personId,
        (tx) =>
          createSeries(
            input,
            calendarEditor(principal(actor)),
            seriesStore(tx, bookings, templates, actor.personId),
            new Date(),
          ),
        verifyWriteActor(auth, access, actor),
      ),
    updateSeries: (actor, command) =>
      db.writeOwned(
        "events",
        actor.personId,
        (tx) => {
          const notice = eventTransaction(
            tx,
            reconcileAssignments,
            queueScheduleNotice,
            bookings,
            actor.personId,
            tasks,
          );
          const now = new Date();
          const store = seriesStore(tx, bookings, templates, actor.personId, {
            async changed(eventId, previous, reconfirm) {
              const current = await notice.loadEvent(eventId);
              if (!current || !scheduleMoved(previous, current.schedule))
                return;
              const changedPeople = await applyScheduleChange(notice, {
                event: current.event,
                eventId,
                previous,
                schedule: current.schedule,
                now,
                reconfirm,
              });
              db.afterCommit(() => updates.publish(new Set(changedPeople)));
            },
            async archived(eventId) {
              const event = await tx.event.findUniqueOrThrow({
                where: { id: eventId },
                include: eventInclude,
              });
              // Capture bookers before cancellation removes them from active participants.
              const extras = await notice.extraRecipients(eventId);
              await bookings.cancel(eventId);
              const changedPeople = await notice.cancelServiceAssignments(
                eventId,
                now,
              );
              await notice.recordChange(
                event,
                event.appointment,
                event.appointment,
                false,
              );
              const recipients = new Map(
                extras.map((recipient) => [recipient.personId, recipient]),
              );
              // Service cancellation already sends its own notice.
              for (const id of changedPeople) recipients.delete(id);
              if (event.appointment.endsAt > now)
                for (const recipient of recipients.values())
                  await notice.queueScheduleNotice(event, recipient);
              db.afterCommit(() =>
                updates.publish(
                  new Set([...changedPeople, ...recipients.keys()]),
                ),
              );
            },
          });
          return updateSeries(
            command,
            calendarEditor(principal(actor)),
            store,
            now,
          );
        },
        verifyWriteActor(auth, access, actor),
      ),
    async create(actor, command) {
      const event = await createEvent(
        command,
        eventEditor(principal(actor)),
        port(actor),
      );
      return serializeEvent(actor, event);
    },
    updateSchedule,
    async archive(actor, command) {
      const people = await archiveEvent(
        command,
        eventEditor(principal(actor)),
        port(actor),
      );
      db.afterCommit(() => updates.publish(new Set(people)));
      return { ok: true };
    },
  };
}
