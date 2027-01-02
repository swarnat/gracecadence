import {
  calendarPermissions,
  eventGroupPermissions,
} from "@gemeinde/contracts/access";
import {
  calendarEditor,
  getEventDetails,
  listCalendarEvents,
  listSelectableVenues,
  listServicePlan,
  listStandaloneAppointments,
  listVisibleEventGroups,
  type CalendarSelection,
} from "@gemeinde/backend/events";
import type { Prisma } from "@prisma/client";
import {
  eventWhere,
  principal,
  scoped,
  scopesFor,
  type Actor,
} from "../../access";
import type { Database, DatabaseReadClient } from "../../database";
import {
  activeEvents,
  appointmentOverlap,
  eventInclude,
  serializeEvent,
  serializeEventGroup,
  withPositions,
} from "../../event-view";
import type { UseCaseInput } from "../use-case-input";

const byName = { name: "asc" } as const;
const order = [
  { appointment: { startsAt: "asc" } },
  { id: "asc" },
] satisfies Prisma.EventOrderByWithRelationInput[];
function events(
  db: DatabaseReadClient,
  selection: CalendarSelection,
  visibility: Prisma.EventWhereInput,
) {
  return db.event.findMany({
    where: {
      ...activeEvents,
      eventGroupId: selection.eventGroupId,
      appointment: appointmentOverlap(selection),
      ...visibility,
    },
    include: eventInclude,
    orderBy: order,
  });
}

async function calendar(
  db: Database,
  actor: Actor,
  query: UseCaseInput<typeof listCalendarEvents>,
) {
  return listCalendarEvents(query, async (selection) => {
    const rows = await events(
      db.readClient("events"),
      selection,
      eventWhere(actor, ...calendarPermissions),
    );
    return rows.map((event) => serializeEvent(actor, event));
  });
}

function details(
  db: Database,
  actor: Actor,
  query: UseCaseInput<typeof getEventDetails>,
) {
  const read = db.readClient("events");
  return getEventDetails(query, {
    async load(id) {
      const event = await read.event.findFirst({
        where: { id, ...activeEvents },
        include: {
          ...eventInclude,
          publication: { select: { eventId: true } },
        },
      });
      if (!event) return null;
      const { publication, ...row } = event;
      return { ...serializeEvent(actor, row), published: publication !== null };
    },
    loadPositions: (event) => withPositions(read, event),
  });
}

function standalone(
  db: Database,
  actor: Actor,
  query: UseCaseInput<typeof listStandaloneAppointments>,
) {
  const editor = calendarEditor(principal(actor));
  return listStandaloneAppointments(query, async (period) => {
    const appointments = await db.readClient("events").appointment.findMany({
      where: {
        event: null,
        ...appointmentOverlap(period),
        ...scoped<Prisma.AppointmentWhereInput>(
          scopesFor(actor, "calendar.read"),
          { CAMPUS: (ids) => ({ venue: { campusId: { in: ids } } }) },
        ),
      },
      include: { venue: true },
      orderBy: { startsAt: "asc" },
    });
    return appointments.map((appointment) => ({
      ...appointment,
      canEdit: editor.canEdit({ campusId: appointment.venue.campusId }),
    }));
  });
}

function servicePlan(
  db: Database,
  actor: Actor,
  query: UseCaseInput<typeof listServicePlan>,
) {
  return listServicePlan(query, async (selection) => {
    const read = db.readClient("events");
    const rows = await events(
      read,
      selection,
      eventWhere(actor, "service.read", "service.assign"),
    );
    return Promise.all(
      rows.map((event) => withPositions(read, serializeEvent(actor, event))),
    );
  });
}

function eventGroups(
  db: Database,
  actor: Actor,
  query: UseCaseInput<typeof listVisibleEventGroups>,
) {
  return listVisibleEventGroups(query, async () => {
    const grants = eventGroupPermissions.flatMap((rule) =>
      scopesFor(actor, rule),
    );
    const groups = await db.readClient("events").eventGroup.findMany({
      where: {
        archivedAt: null,
        ...scoped<Prisma.EventGroupWhereInput>(grants, {
          CAMPUS: (ids) => ({ campusId: { in: ids } }),
          EVENT_GROUP: (ids) => ({ id: { in: ids } }),
        }),
      },
      orderBy: byName,
    });
    return groups.map((group) => serializeEventGroup(actor, group));
  });
}

function venues(
  db: Database,
  actor: Actor,
  query: UseCaseInput<typeof listSelectableVenues>,
) {
  const read = db.readClient("events");
  return listSelectableVenues(query, {
    async loadEventGroup(id) {
      const group = await read.eventGroup.findFirst({
        where: { id, archivedAt: null },
      });
      return group && serializeEventGroup(actor, group);
    },
    listForCampus: (campusId) =>
      read.venue.findMany({
        where: { archivedAt: null, campusId },
        orderBy: byName,
      }),
    listVisible: () =>
      read.venue.findMany({
        where: {
          archivedAt: null,
          ...scoped<Prisma.VenueWhereInput>(
            [
              ...scopesFor(actor, "venue.manage"),
              ...scopesFor(actor, "calendar.edit"),
            ],
            { CAMPUS: (ids) => ({ campusId: { in: ids } }) },
          ),
        },
        orderBy: byName,
      }),
  });
}

export function createEventQueries(database: Database) {
  return {
    listCalendar: (
      actor: Actor,
      query: UseCaseInput<typeof listCalendarEvents>,
    ) => calendar(database, actor, query),
    getDetails: (actor: Actor, query: UseCaseInput<typeof getEventDetails>) =>
      details(database, actor, query),
    listStandalone: (
      actor: Actor,
      query: UseCaseInput<typeof listStandaloneAppointments>,
    ) => standalone(database, actor, query),
    listServicePlan: (
      actor: Actor,
      query: UseCaseInput<typeof listServicePlan>,
    ) => servicePlan(database, actor, query),
    listEventGroups: (
      actor: Actor,
      query: UseCaseInput<typeof listVisibleEventGroups>,
    ) => eventGroups(database, actor, query),
    listVenues: (
      actor: Actor,
      query: UseCaseInput<typeof listSelectableVenues>,
    ) => venues(database, actor, query),
  };
}
export type EventQueries = ReturnType<typeof createEventQueries>;
