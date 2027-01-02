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
import {
  copySeriesPublication,
  endPublication,
  inheritPublication,
} from "./publication";
import { templateRow } from "./templates";

const dateString = (date: Date) => date.toISOString().slice(0, 10);
const asDate = (date: string) => new Date(date + "T00:00:00Z");
const serialize = (row: AppointmentSeries) => ({
  ...row,
  templateId: row.templateId ?? undefined,
  rule: recurrenceInput.parse(row.rule),
  endsBefore: row.endsBefore && dateString(row.endsBefore),
});
/** Reactions of a write on the events of a series; a preview has none. */
export type SeriesEffects = {
  changed(
    eventId: string,
    previous: { title: string; venueId: string; startsAt: Date; endsAt: Date },
    reconfirm: boolean,
  ): Promise<void>;
  archived(eventId: string): Promise<void>;
};

/** What a series store needs besides the transaction. */
interface SeriesContext {
  readonly bookings: EventResourceBookings;
  readonly templates: EventTemplateEffects;
  readonly requestedById: string | null;
  readonly effects?: SeriesEffects;
}
type Tx = Prisma.TransactionClient;

function occurrenceRow(entry: {
  id: string;
  archivedAt: Date | null;
  appointment: Prisma.AppointmentGetPayload<Record<string, never>>;
}) {
  const { seriesId, occurrenceDate, ...data } = entry.appointment;
  if (!seriesId || !occurrenceDate) return null;
  return {
    ...data,
    id: entry.id,
    seriesId,
    date: dateString(occurrenceDate),
    archived: !!(entry.archivedAt ?? data.archivedAt),
  };
}

async function venueStatus(tx: Tx, id: string, campusId: string) {
  const venue = await tx.venue.findFirst({
    where: { id, campusId },
    select: { archivedAt: true },
  });
  if (!venue) return null;
  return venue.archivedAt ? "archived" : "active";
}

async function saveSeries(
  tx: Tx,
  data: Parameters<SeriesStore["save"]>[0],
  id?: string,
) {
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
}

async function addOccurrence(
  tx: Tx,
  context: SeriesContext,
  seriesId: string,
  { date, ...schedule }: Parameters<SeriesStore["add"]>[1],
) {
  const series = await tx.appointmentSeries.findUniqueOrThrow({
    where: { id: seriesId },
  });
  const appointment = await tx.appointment.create({
    data: { ...schedule, seriesId, occurrenceDate: asDate(date) },
  });
  const event = await tx.event.create({
    data: { appointmentId: appointment.id, eventGroupId: series.eventGroupId },
  });
  const template =
    series.templateId &&
    (await tx.eventTemplate.findUnique({ where: { id: series.templateId } }));
  if (template)
    await context.templates.initialize(event.id, templateRow(template));
  await context.bookings.create(
    event.id,
    schedule,
    context.requestedById,
    template ? template.resourceIds : [],
  );
  await inheritPublication(tx, seriesId, event.id);
  return event.id;
}

async function changeOccurrence(
  tx: Tx,
  effects: SeriesEffects | undefined,
  ...[previous, schedule, slot, reconfirm]: Parameters<SeriesStore["change"]>
) {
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
      seriesId: slot.seriesId,
      occurrenceDate: asDate(slot.date),
      detached: slot.detached,
      scheduleVersion: scheduleMoved(event.appointment, schedule)
        ? { increment: 1 }
        : undefined,
      revision: { increment: 1 },
    },
  });
  await effects?.changed(event.id, event.appointment, reconfirm);
}

/** Outside of a series an appointment cannot differ from one either. */
const noSlot = { seriesId: null, occurrenceDate: null, detached: false };

async function archiveOccurrence(
  tx: Tx,
  effects: SeriesEffects | undefined,
  previous: Parameters<SeriesStore["archive"]>[0],
) {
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
      ...noSlot,
    },
  });
  await endPublication(tx, previous.id, null);
  await effects?.archived(previous.id);
}

async function saveSlot(
  tx: Tx,
  occurrence: { id: string },
  data: Pick<
    Prisma.AppointmentUncheckedUpdateInput,
    "seriesId" | "occurrenceDate" | "detached"
  >,
) {
  const { appointmentId } = await tx.event.findUniqueOrThrow({
    where: { id: occurrence.id },
    select: { appointmentId: true },
  });
  await tx.appointment.update({
    where: { id: appointmentId },
    data,
  });
}

/** Reads of a series and its occurrences. */
function seriesReads(tx: Tx) {
  return {
    async target(eventGroupId: string) {
      const group = await tx.eventGroup.findFirst({
        where: { id: eventGroupId, archivedAt: null },
        select: { campusId: true },
      });
      return group && { eventGroupId, campusId: group.campusId };
    },
    async validTemplate(id: string, eventGroupId: string) {
      return !!(await tx.eventTemplate.findFirst({
        where: { id, eventGroupId, archivedAt: null },
        select: { id: true },
      }));
    },
    async load(id: string) {
      const series = await tx.appointmentSeries.findUnique({ where: { id } });
      return series && serialize(series);
    },
    async occurrence(id: string) {
      const event = await tx.event.findUnique({
        where: { id },
        include: { appointment: true },
      });
      return event && occurrenceRow(event);
    },
    async occurrences(seriesId: string) {
      const events = await tx.event.findMany({
        where: { appointment: { seriesId } },
        include: { appointment: true },
        orderBy: { appointment: { occurrenceDate: "asc" } },
      });
      return events.map(occurrenceRow).filter((entry) => entry !== null);
    },
    async skipped(seriesId: string) {
      const rows = await tx.seriesSkip.findMany({
        where: { seriesId },
        select: { date: true },
      });
      return rows.map(({ date }) => dateString(date));
    },
  };
}

export function seriesStore(tx: Tx, context: SeriesContext): SeriesStore {
  const { effects } = context;
  return {
    ...seriesReads(tx),
    venueStatus: (id, campusId) => venueStatus(tx, id, campusId),
    save: (data, id) => saveSeries(tx, data, id),
    add: (seriesId, occurrence) =>
      addOccurrence(tx, context, seriesId, occurrence),
    change: (...args) => changeOccurrence(tx, effects, ...args),
    archive: (occurrence) => archiveOccurrence(tx, effects, occurrence),
    releaseSlot: (occurrence) => saveSlot(tx, occurrence, noSlot),
    setOccurrenceSlot: (occurrence, seriesId, date) =>
      saveSlot(tx, occurrence, {
        seriesId,
        occurrenceDate: asDate(date),
        detached: occurrence.detached,
      }),
    copyPublication: (id, nextId) => copySeriesPublication(tx, id, nextId),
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
  const context: SeriesContext = { bookings, templates, requestedById: null };
  const refreshAll = async () => {
    const now = new Date();
    const active = await db.readClient("events").appointmentSeries.findMany({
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
        refreshSeries(id, seriesStore(tx, context), now),
      );
  };
  return { onApplicationBootstrap: () => mail.dailySeries(refreshAll) };
}
