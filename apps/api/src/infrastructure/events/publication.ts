import { renderCalendar } from "@gemeinde/backend/accounts";
import {
  eventPublisher,
  getEventPublication,
  getPublicEvent,
  listPublicCampuses,
  listPublicEvents,
  publicCalendarEntries,
  publishEvent,
  withdrawEvent,
  type PublicationStore,
  type PublicEventPort,
} from "@gemeinde/backend/events";
import type {
  EventsDownloadPublicQuery,
  EventsGetPublicationQuery,
  EventsGetPublicQuery,
  EventsListPublicCampusesQuery,
  EventsListPublicQuery,
  EventsPublishCommand,
  EventsSubscribePublicQuery,
  EventsWithdrawCommand,
  PublicationText,
} from "@gemeinde/contracts/event-publication";
import type { Prisma } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database, DatabaseReadClient } from "../../database";
import { activeEvents, eventTarget } from "../../event-view";
import type { WriteDeps } from "../write-transaction";
import { eventsWrite } from "./write";

const texts = { select: { title: true, description: true } } as const;
const dateString = (date: Date) => date.toISOString().slice(0, 10);

function publicationReads(db: Pick<DatabaseReadClient, "event">) {
  return {
    async load(eventId: string) {
      const event = await db.event.findFirst({
        where: { id: eventId, ...activeEvents },
        select: {
          eventGroupId: true,
          eventGroup: true,
          publication: texts,
          appointment: {
            select: {
              seriesId: true,
              occurrenceDate: true,
              series: { select: { publication: texts } },
            },
          },
        },
      });
      if (!event) return null;
      const { seriesId, occurrenceDate, series } = event.appointment;
      return {
        target: eventTarget(event),
        published: event.publication,
        series: series?.publication ?? null,
        slot:
          seriesId && occurrenceDate
            ? { seriesId, date: dateString(occurrenceDate) }
            : null,
      };
    },
  };
}

type PublicationTx = Pick<Prisma.TransactionClient, "eventPublication">;

async function removeEvent(tx: PublicationTx, eventId: string) {
  const where = { eventId };
  if (await tx.eventPublication.findUnique({ where }))
    await tx.eventPublication.delete({ where });
}

async function saveEvent(
  tx: Prisma.TransactionClient,
  eventId: string,
  text: PublicationText | null,
) {
  if (text)
    await tx.eventPublication.upsert({
      where: { eventId },
      update: text,
      create: { eventId, ...text },
    });
  else await removeEvent(tx, eventId);
}

async function saveSeries(
  tx: Prisma.TransactionClient,
  seriesId: string,
  text: PublicationText | null,
) {
  if (text)
    await tx.seriesPublication.upsert({
      where: { seriesId },
      update: text,
      create: { seriesId, ...text },
    });
  else {
    const found = await tx.seriesPublication.findUnique({
      where: { seriesId },
    });
    if (found) await tx.seriesPublication.delete({ where: { seriesId } });
  }
}

/** An added event of a published series is public from the start. */
export async function inheritPublication(
  tx: Prisma.TransactionClient,
  seriesId: string,
  eventId: string,
) {
  const text = await tx.seriesPublication.findUnique({
    where: { seriesId },
    ...texts,
  });
  if (text) await saveEvent(tx, eventId, text);
}

/** The second part of a split series stays as public as the first one. */
export async function copySeriesPublication(
  tx: Prisma.TransactionClient,
  from: string,
  to: string,
) {
  const text = await tx.seriesPublication.findUnique({
    where: { seriesId: from },
    ...texts,
  });
  if (text) await saveSeries(tx, to, text);
}

/** Shows a removed event as canceled, or nowhere any more. */
export async function endPublication(
  tx: PublicationTx,
  eventId: string,
  canceledAt: Date | null,
) {
  if (canceledAt)
    await tx.eventPublication.updateMany({
      where: { eventId },
      data: { canceledAt },
    });
  else await removeEvent(tx, eventId);
}

function publicationStore(tx: Prisma.TransactionClient): PublicationStore {
  return {
    ...publicationReads(tx),
    async seriesEvents(seriesId) {
      const events = await tx.event.findMany({
        where: {
          archivedAt: null,
          appointment: {
            seriesId,
            archivedAt: null,
            endsAt: { gt: new Date() },
          },
        },
        select: { id: true, appointment: { select: { occurrenceDate: true } } },
      });
      return events.flatMap(({ id, appointment: { occurrenceDate } }) =>
        occurrenceDate ? [{ id, date: dateString(occurrenceDate) }] : [],
      );
    },
    saveEvent: (eventId, text) => saveEvent(tx, eventId, text),
    saveSeries: (seriesId, text) => saveSeries(tx, seriesId, text),
  };
}

/** Changes what the public sees of an event. */
export function createEventPublication(
  db: Database,
  auth: Auth,
  access: Access,
) {
  const deps: WriteDeps = { db, auth, access };
  const publisher = (actor: Actor) => eventPublisher(principal(actor));
  const port = (actor: Actor) => ({
    inTransaction: <T>(work: (store: PublicationStore) => Promise<T>) =>
      eventsWrite(deps, actor, (tx) => work(publicationStore(tx))),
  });
  return {
    publish: (actor: Actor, command: EventsPublishCommand) =>
      publishEvent(publisher(actor), command, port(actor)),
    withdraw: (actor: Actor, command: EventsWithdrawCommand) =>
      withdrawEvent(publisher(actor), command, port(actor)),
    get: (actor: Actor, query: EventsGetPublicationQuery) =>
      getEventPublication(
        publisher(actor),
        query,
        publicationReads(db.readClient("events")),
      ),
  };
}
export type EventPublicationUseCases = ReturnType<
  typeof createEventPublication
>;

const publishedEvent = {
  id: true,
  publication: true,
  appointment: { include: { venue: true } },
  eventGroup: { select: { campus: { select: { id: true, name: true } } } },
} satisfies Prisma.EventSelect;

const publicNow = ({
  endsAfter,
  canceledEndsAfter,
}: Parameters<PublicEventPort["campuses"]>[0]) =>
  ({
    OR: [
      {
        archivedAt: null,
        publication: { canceledAt: null },
        appointment: { endsAt: { gt: endsAfter } },
      },
      {
        publication: { canceledAt: { not: null } },
        appointment: { endsAt: { gt: canceledEndsAfter } },
      },
    ],
  }) satisfies Prisma.EventWhereInput;

function publicEventPort(db: Database): PublicEventPort {
  return {
    now: () => new Date(),
    async published({ take, campusId, eventId, ...period }) {
      const events = await db.readClient("events").event.findMany({
        where: {
          id: eventId,
          eventGroup: { archivedAt: null, campusId },
          ...publicNow(period),
        },
        select: publishedEvent,
        orderBy: [{ appointment: { startsAt: "asc" } }, { id: "asc" }],
        take,
      });
      return events.flatMap(({ id, publication, appointment, eventGroup }) =>
        publication
          ? [
              {
                id,
                appointmentId: appointment.id,
                publicTitle: publication.title,
                title: appointment.title,
                description: publication.description,
                startsAt: appointment.startsAt,
                endsAt: appointment.endsAt,
                venue: appointment.venue,
                campus: eventGroup.campus,
                canceledAt: publication.canceledAt,
                revision: appointment.revision,
              },
            ]
          : [],
      );
    },
    async campuses(period) {
      const groups = await db.readClient("events").eventGroup.findMany({
        where: { archivedAt: null, events: { some: publicNow(period) } },
        select: publishedEvent.eventGroup.select,
        distinct: ["campusId"],
        orderBy: { campus: { name: "asc" } },
      });
      return groups.map(({ campus }) => campus);
    },
  };
}

/** What anybody may read without signing in. */
export function createPublicEvents(db: Database) {
  const port = publicEventPort(db);
  const calendar = async (filter: { campusId?: string; eventId?: string }) =>
    renderCalendar(await publicCalendarEntries(filter, port), port.now());
  return {
    list: (query: EventsListPublicQuery) => listPublicEvents(query, port),
    campuses: (query: EventsListPublicCampusesQuery) =>
      listPublicCampuses(query, port),
    get: (query: EventsGetPublicQuery) => getPublicEvent(query, port),
    subscribe: ({ filter }: EventsSubscribePublicQuery) => calendar(filter),
    download: ({ eventId }: EventsDownloadPublicQuery) => calendar({ eventId }),
    /** Whether the public page would show any event. */
    available: async () =>
      (
        await listPublicEvents(
          { name: "events.list-public.v1", filter: { limit: 1 } },
          port,
        )
      ).length > 0,
  };
}
export type PublicEvents = ReturnType<typeof createPublicEvents>;
