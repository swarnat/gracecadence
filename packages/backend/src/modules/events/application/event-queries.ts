import type { EventQuery } from "@gemeinde/contracts/events";
import { UseCaseError } from "@gemeinde/foundation";
import { calendarPeriod } from "../domain/calendar-period.js";

type Query<Name extends EventQuery["name"]> = Extract<
  EventQuery,
  { name: Name }
>;
export type CalendarSelection = ReturnType<typeof calendarPeriod> & {
  eventGroupId?: string;
};

export function listCalendarEvents<Event>(
  query: Query<"events.list-calendar.v1">,
  list: (selection: CalendarSelection) => Promise<Event[]>,
) {
  return list({
    ...calendarPeriod(query.filter),
    eventGroupId: query.filter.eventGroupId,
  });
}

export async function getEventDetails<
  Event extends { canOpen: boolean },
  Detail,
>(
  query: Query<"events.get-details.v1">,
  port: {
    load(eventId: string): Promise<Event | null>;
    loadPositions(event: Event): Promise<Detail>;
  },
) {
  const event = await port.load(query.eventId);
  if (!event) throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
  if (!event.canOpen) throw new UseCaseError("forbidden", "Forbidden");
  return port.loadPositions(event);
}

export async function listStandaloneAppointments<Appointment>(
  query: Query<"appointments.list-standalone.v1">,
  list: (period: ReturnType<typeof calendarPeriod>) => Promise<Appointment[]>,
) {
  const period = calendarPeriod(query.filter);
  return query.filter.eventGroupId ? [] : list(period);
}

export function listServicePlan<Detail>(
  query: Query<"service-plan.list.v1">,
  list: (selection: CalendarSelection) => Promise<Detail[]>,
) {
  return list({
    ...calendarPeriod(query.filter),
    eventGroupId: query.filter.eventGroupId,
  });
}

export function listVisibleEventGroups<Group>(
  _query: Query<"event-groups.list-visible.v1">,
  list: () => Promise<Group[]>,
) {
  return list();
}

export async function listSelectableVenues<Venue>(
  query: Query<"venues.list-selectable.v1">,
  port: {
    loadEventGroup(
      eventGroupId: string,
    ): Promise<{ campusId: string; canEdit: boolean } | null>;
    listForCampus(campusId: string): Promise<Venue[]>;
    listVisible(): Promise<Venue[]>;
  },
) {
  if (!query.eventGroupId) return port.listVisible();
  const group = await port.loadEventGroup(query.eventGroupId);
  if (!group) throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
  if (!group.canEdit)
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
  return port.listForCampus(group.campusId);
}
