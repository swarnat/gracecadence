import {
  recurrenceInput,
  type EventTemplateEffects,
} from "@gemeinde/contracts/events";
import type { EventResourceBookings } from "@gemeinde/contracts/resources";
import {
  refreshSeries,
  scheduleMoved,
  type SeriesStore,
} from "@gemeinde/backend/events";
import type { AppointmentSeries, Prisma } from "@prisma/client";
import type { Database } from "../../database";
import { eventInclude } from "../../event-view";
import type { Mail } from "../../mail";
import { templateRow } from "./templates";

const dateString = (date: Date) => date.toISOString().slice(0, 10);
const asDate = (date: string) => new Date(date + "T00:00:00Z");
const serialize = (row: AppointmentSeries) => ({
  ...row,
  templateId: row.templateId ?? undefined,
  rule: recurrenceInput.parse(row.rule),
  endsBefore: row.endsBefore && dateString(row.endsBefore),
});
type Effects = {
  changed(
    eventId: string,
    previous: { title: string; venueId: string; startsAt: Date; endsAt: Date },
    reconfirm: boolean,
  ): Promise<void>;
  archived(eventId: string): Promise<void>;
};

export function seriesStore(
  tx: Prisma.TransactionClient,
  bookings: EventResourceBookings,
  templates: EventTemplateEffects,
  requestedById: string | null,
  effects?: Effects,
): SeriesStore {
  const row = (entry: {
    id: string;
    archivedAt: Date | null;
    appointment: Prisma.AppointmentGetPayload<Record<string, never>>;
  }) => {
    const { seriesId, occurrenceDate, ...data } = entry.appointment;
    return seriesId && occurrenceDate
      ? {
          ...data,
          id: entry.id,
          seriesId,
          date: dateString(occurrenceDate),
          archived: !!(entry.archivedAt ?? data.archivedAt),
        }
      : null;
  };
  return {
    async target(eventGroupId) {
      const group = await tx.eventGroup.findFirst({
        where: { id: eventGroupId, archivedAt: null },
        select: { campusId: true },
      });
      return group && { eventGroupId, campusId: group.campusId };
    },
    async venueStatus(id, campusId) {
      const venue = await tx.venue.findFirst({
        where: { id, campusId },
        select: { archivedAt: true },
      });
      return venue && (venue.archivedAt ? "archived" : "active");
    },
    async validTemplate(id, eventGroupId) {
      return !!(await tx.eventTemplate.findFirst({
        where: { id, eventGroupId, archivedAt: null },
        select: { id: true },
      }));
    },
    async load(id) {
      const series = await tx.appointmentSeries.findUnique({ where: { id } });
      return series && serialize(series);
    },
    async save(data, id) {
      const entry = {
        eventGroupId: data.eventGroupId,
        venueId: data.venueId,
        title: data.title,
        templateId: data.templateId,
        rule: recurrenceInput.parse(data.rule),
        endsBefore: data.endsBefore && asDate(data.endsBefore),
      };
      return serialize(
        id
          ? await tx.appointmentSeries.update({ where: { id }, data: entry })
          : await tx.appointmentSeries.create({ data: entry }),
      );
    },
    async occurrence(id) {
      const event = await tx.event.findUnique({
        where: { id },
        include: { appointment: true },
      });
      return event && row(event);
    },
    async occurrences(seriesId) {
      const events = await tx.event.findMany({
        where: { appointment: { seriesId } },
        include: { appointment: true },
        orderBy: { appointment: { occurrenceDate: "asc" } },
      });
      return events.map(row).filter((entry) => entry !== null);
    },
    async add(seriesId, { date, ...schedule }) {
      const series = await tx.appointmentSeries.findUniqueOrThrow({
        where: { id: seriesId },
      });
      const appointment = await tx.appointment.create({
        data: { ...schedule, seriesId, occurrenceDate: asDate(date) },
      });
      const event = await tx.event.create({
        data: {
          appointmentId: appointment.id,
          eventGroupId: series.eventGroupId,
        },
      });
      const template =
        series.templateId &&
        (await tx.eventTemplate.findUnique({
          where: { id: series.templateId },
        }));
      if (template) await templates.initialize(event.id, templateRow(template));
      await bookings.create(
        event.id,
        schedule,
        requestedById,
        template ? template.resourceIds : [],
      );
      return event.id;
    },
    async change(previous, schedule, { seriesId, date, detached }, reconfirm) {
      const event = await tx.event.findUniqueOrThrow({
        where: { id: previous.id },
        include: eventInclude,
      });
      const { title, venueId, startsAt, endsAt } = schedule;
      await tx.appointment.update({
        where: { id: event.appointmentId },
        data: {
          title,
          venueId,
          startsAt,
          endsAt,
          seriesId,
          occurrenceDate: asDate(date),
          detached,
          scheduleVersion: scheduleMoved(event.appointment, schedule)
            ? { increment: 1 }
            : undefined,
          revision: { increment: 1 },
        },
      });
      await effects?.changed(event.id, event.appointment, reconfirm);
    },
    async archive(previous, releaseSlot) {
      const at = new Date();
      const event = await tx.event.update({
        where: { id: previous.id },
        data: { archivedAt: at },
      });
      await tx.appointment.update({
        where: { id: event.appointmentId },
        data: {
          archivedAt: at,
          scheduleVersion: { increment: 1 },
          revision: { increment: 1 },
          ...(releaseSlot && { seriesId: null, occurrenceDate: null }),
        },
      });
      await effects?.archived(previous.id);
    },
    async setOccurrenceSlot(occurrence, seriesId, date) {
      const { appointmentId } = await tx.event.findUniqueOrThrow({
        where: { id: occurrence.id },
        select: { appointmentId: true },
      });
      await tx.appointment.update({
        where: { id: appointmentId },
        data: { seriesId, occurrenceDate: asDate(date) },
      });
    },
    async skipped(seriesId) {
      const rows = await tx.seriesSkip.findMany({
        where: { seriesId },
        select: { date: true },
      });
      return rows.map(({ date }) => dateString(date));
    },
    async moveSkip(seriesId, date, nextId, nextDate) {
      await tx.seriesSkip.update({
        where: { seriesId_date: { seriesId, date: asDate(date) } },
        data: { seriesId: nextId, date: asDate(nextDate) },
      });
    },
  };
}

export function createSeriesWorker(
  db: Database,
  mail: Mail,
  bookings: EventResourceBookings,
  templates: EventTemplateEffects,
) {
  return {
    onApplicationBootstrap: () =>
      mail.dailySeries(async () => {
        const now = new Date();
        const active = await db
          .readClient("events")
          .appointmentSeries.findMany({
            where: {
              eventGroup: { archivedAt: null },
              OR: [
                { endsBefore: null },
                { endsBefore: { gt: asDate(dateString(now)) } },
              ],
            },
            select: { id: true },
          });
        for (const { id } of active)
          await db.writeOwned("events", null, (tx) =>
            refreshSeries(id, seriesStore(tx, bookings, templates, null), now),
          );
      }),
  };
}
