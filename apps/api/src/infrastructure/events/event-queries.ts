import {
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
  allows,
  eventVisibility,
  eventWhere,
  scoped,
  scopesFor,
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

export function createEventQueries(database: Database): EventQueries {
  return {
    listCalendar: (actor, filter) =>
      listCalendarEvents(
        { name: "events.list-calendar.v1", filter },
        async (selection) => {
          const rows = await events(
            database.readClient("events"),
            selection,
            eventWhere(
              actor,
              "calendar.read",
              "calendar.edit",
              ...eventVisibility,
            ),
          );
          return rows.map((event) => serializeEvent(actor, event));
        },
      ),
    getDetails: (actor, eventId) =>
      getEventDetails(
        { name: "events.get-details.v1", eventId },
        {
          async load(id) {
            const event = await database.readClient("events").event.findFirst({
              where: { id, ...activeEvents },
              include: eventInclude,
            });
            return event && serializeEvent(actor, event);
          },
          loadPositions: (event) =>
            withPositions(database.readClient("events"), event),
        },
      ),
    listStandalone: (actor, filter) =>
      listStandaloneAppointments(
        { name: "appointments.list-standalone.v1", filter },
        async (period) => {
          const appointments = await database
            .readClient("events")
            .appointment.findMany({
              where: {
                event: null,
                ...appointmentOverlap(period),
                ...scoped<Prisma.AppointmentWhereInput>(
                  scopesFor(actor, "calendar.read"),
                  {
                    CAMPUS: (ids) => ({ venue: { campusId: { in: ids } } }),
                  },
                ),
              },
              include: { venue: true },
              orderBy: { startsAt: "asc" },
            });
          return appointments.map((appointment) => ({
            ...appointment,
            canEdit: allows(actor.rights, "calendar.edit", {
              campusId: appointment.venue.campusId,
            }),
          }));
        },
      ),
    listServicePlan: (actor, filter) =>
      listServicePlan(
        { name: "service-plan.list.v1", filter },
        async (selection) => {
          const db = database.readClient("events");
          const rows = await events(
            db,
            selection,
            eventWhere(actor, "service.read", "service.assign"),
          );
          return Promise.all(
            rows.map((event) =>
              withPositions(db, serializeEvent(actor, event)),
            ),
          );
        },
      ),
    listEventGroups: (actor) =>
      listVisibleEventGroups(
        { name: "event-groups.list-visible.v1" },
        async () => {
          const grants = eventGroupPermissions.flatMap((rule) =>
            scopesFor(actor, rule),
          );
          const groups = await database
            .readClient("events")
            .eventGroup.findMany({
              where: {
                archivedAt: null,
                ...scoped<Prisma.EventGroupWhereInput>(grants, {
                  CAMPUS: (ids) => ({ campusId: { in: ids } }),
                  EVENT_GROUP: (ids) => ({ id: { in: ids } }),
                }),
              },
              orderBy: { name: "asc" },
            });
          return groups.map((group) => serializeEventGroup(actor, group));
        },
      ),
    listVenues: (actor, eventGroupId) =>
      listSelectableVenues(
        { name: "venues.list-selectable.v1", eventGroupId },
        {
          async loadEventGroup(id) {
            const group = await database
              .readClient("events")
              .eventGroup.findFirst({
                where: { id, archivedAt: null },
              });
            return group && serializeEventGroup(actor, group);
          },
          listForCampus: (campusId) =>
            database.readClient("events").venue.findMany({
              where: { archivedAt: null, campusId },
              orderBy: { name: "asc" },
            }),
          listVisible: () =>
            database.readClient("events").venue.findMany({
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
              orderBy: { name: "asc" },
            }),
        },
      ),
  };
}
