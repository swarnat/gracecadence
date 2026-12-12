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
import { eventGroupPermissions } from "@gemeinde/shared";
import type { Prisma } from "@prisma/client";
import {
  eventVisibility,
  eventWhere,
  principal,
  scoped,
  scopesFor,
  type Actor,
} from "../../access";
import type { EventQueries } from "../../event-query";
import type { Database, DatabaseReadClient } from "../../database";
import {
  activeEvents,
  appointmentOverlap,
  eventInclude,
  serializeEvent,
  serializeEventGroup,
  withPositions,
} from "../../event-view";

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

type Filter<K extends keyof EventQueries> = Parameters<EventQueries[K]>[1];

async function calendar(
  db: Database,
  actor: Actor,
  filter: Filter<"listCalendar">,
) {
  return listCalendarEvents(
    { name: "events.list-calendar.v1", filter },
    async (selection) => {
      const rows = await events(
        db.readClient("events"),
        selection,
        eventWhere(actor, "calendar.read", "calendar.edit", ...eventVisibility),
      );
      return rows.map((event) => serializeEvent(actor, event));
    },
  );
}

function details(db: Database, actor: Actor, eventId: string) {
  const read = db.readClient("events");
  return getEventDetails(
    { name: "events.get-details.v1", eventId },
    {
      async load(id) {
        const event = await read.event.findFirst({
          where: { id, ...activeEvents },
          include: eventInclude,
        });
        return event && serializeEvent(actor, event);
      },
      loadPositions: (event) => withPositions(read, event),
    },
  );
}

function standalone(
  db: Database,
  actor: Actor,
  filter: Filter<"listStandalone">,
) {
  const editor = calendarEditor(principal(actor));
  return listStandaloneAppointments(
    { name: "appointments.list-standalone.v1", filter },
    async (period) => {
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
    },
  );
}

function servicePlan(
  db: Database,
  actor: Actor,
  filter: Filter<"listServicePlan">,
) {
  return listServicePlan(
    { name: "service-plan.list.v1", filter },
    async (selection) => {
      const read = db.readClient("events");
      const rows = await events(
        read,
        selection,
        eventWhere(actor, "service.read", "service.assign"),
      );
      return Promise.all(
        rows.map((event) => withPositions(read, serializeEvent(actor, event))),
      );
    },
  );
}

function eventGroups(db: Database, actor: Actor) {
  return listVisibleEventGroups(
    { name: "event-groups.list-visible.v1" },
    async () => {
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
    },
  );
}

function venues(db: Database, actor: Actor, eventGroupId?: string) {
  const read = db.readClient("events");
  return listSelectableVenues(
    { name: "venues.list-selectable.v1", eventGroupId },
    {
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
    },
  );
}

export function createEventQueries(database: Database): EventQueries {
  return {
    listCalendar: (actor, filter) => calendar(database, actor, filter),
    getDetails: (actor, eventId) => details(database, actor, eventId),
    listStandalone: (actor, filter) => standalone(database, actor, filter),
    listServicePlan: (actor, filter) => servicePlan(database, actor, filter),
    listEventGroups: (actor) => eventGroups(database, actor),
    listVenues: (actor, eventGroupId) => venues(database, actor, eventGroupId),
  };
}
