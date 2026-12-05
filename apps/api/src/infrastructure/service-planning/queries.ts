import {
  listAssignmentCandidates,
  listServiceCategories,
  listSelectableServices,
  compareAvailability,
} from "@gemeinde/backend/service-planning";
import type { Prisma } from "@prisma/client";
import { allows, eventWhere, groupWhere } from "../../access";
import type { Database } from "../../database";
import { activeEvents, eventTarget } from "../../event-view";
import { dateObject, dayOf, personLabel } from "../../primitives";
import type { ServicePlanningQueries } from "../../service-planning-query";
import {
  candidateFilter,
  findAssignablePosition,
  serviceForCampus,
} from "../../service-planning-store";
import {
  listPersonalServices,
  previewPersonalService,
} from "./assignment-workflow";

export function createServicePlanningQueries(
  db: Database,
): ServicePlanningQueries {
  function services(where: Prisma.ServiceWhereInput) {
    return db.readClient("service-planning").service.findMany({
      where,
      include: { category: true },
      orderBy: [{ category: { name: "asc" } }, { name: "asc" }],
    });
  }

  return {
    listCategories: (actor) =>
      listServiceCategories(
        { name: "service-categories.list.v1" },
        allows(actor.rights, "service.manage"),
        () =>
          db
            .readClient("service-planning")
            .serviceCategory.findMany({ orderBy: { name: "asc" } }),
      ),
    listServices: (actor, eventId) =>
      listSelectableServices(
        { name: "services.list-selectable.v1", eventId },
        {
          async loadEvent(id) {
            const event = await db
              .readClient("service-planning")
              .event.findFirst({
                where: { id, ...activeEvents },
                select: {
                  eventGroupId: true,
                  eventGroup: { select: { campusId: true } },
                },
              });
            if (!event) return null;
            const target = {
              eventGroupId: event.eventGroupId,
              campusId: event.eventGroup.campusId,
            };
            return {
              ...target,
              canAssign: allows(actor.rights, "service.assign", target),
            };
          },
          listForCampus: (campusId) => services(serviceForCampus(campusId)),
          listManageable: () =>
            services({
              archivedAt: null,
              category: { archivedAt: null },
              team: groupWhere(actor, "service.manage"),
            }),
        },
      ),
    candidates: (actor, positionId) =>
      listAssignmentCandidates(
        { name: "service-assignments.list-candidates.v1", positionId },
        {
          async load(id) {
            const position = await findAssignablePosition(
              db.readClient("service-planning"),
              id,
            );
            return (
              position && {
                ...position,
                startsAt: position.event.appointment.startsAt,
                canAssign: allows(
                  actor.rights,
                  "service.assign",
                  eventTarget(position.event),
                ),
              }
            );
          },
          async list(position) {
            const people = await db
              .readClient("service-planning")
              .person.findMany({
                where: candidateFilter(position),
                orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
              });
            if (!people.length) return [];
            const appointment = position.event.appointment;
            const overlaps = await db
              .readClient("service-planning")
              .assignmentAttempt.findMany({
                where: {
                  personId: { in: people.map(({ id }) => id) },
                  supersededAt: null,
                  OR: [
                    { state: { in: ["ACCEPTED", "SWAP_PENDING"] } },
                    { state: "REQUESTED", expiresAt: { gt: new Date() } },
                  ],
                  position: {
                    archivedAt: null,
                    event: {
                      AND: [
                        activeEvents,
                        eventWhere(actor, "service.read", "service.assign"),
                      ],
                      appointment: {
                        startsAt: { lt: appointment.endsAt },
                        endsAt: { gt: appointment.startsAt },
                      },
                    },
                  },
                },
                distinct: ["personId"],
                select: { personId: true },
              });
            const busy = new Set(overlaps.map(({ personId }) => personId));
            const personIds = people.map(({ id }) => id);
            const now = new Date();
            const eightWeeksAgo = new Date(+now - 56 * 86400000);
            const eventMonth = dayOf(appointment.startsAt).slice(0, 7);
            const monthStart = +dateObject(eventMonth + "-01");
            const dbRead = db.readClient("service-planning");
            const [absences, preferences, assignments] = await Promise.all([
              dbRead.absence.findMany({
                where: {
                  personId: { in: personIds },
                  archivedAt: null,
                  from: {
                    lte: dateObject(dayOf(new Date(+appointment.endsAt - 1))),
                  },
                  through: { gte: dateObject(dayOf(appointment.startsAt)) },
                },
                select: { personId: true },
              }),
              dbRead.servicePreference.findMany({
                where: {
                  personId: { in: personIds },
                  serviceId: position.serviceId,
                },
              }),
              dbRead.assignmentAttempt.findMany({
                where: {
                  personId: { in: personIds },
                  state: "ACCEPTED",
                  supersededAt: null,
                  position: {
                    archivedAt: null,
                    event: {
                      AND: [
                        activeEvents,
                        eventWhere(actor, "service.read", "service.assign"),
                      ],
                      appointment: {
                        archivedAt: null,
                        OR: [
                          { startsAt: { gte: eightWeeksAgo, lt: now } },
                          {
                            startsAt: {
                              gte: new Date(monthStart - 86400000),
                              lt: new Date(monthStart + 32 * 86400000),
                            },
                          },
                        ],
                      },
                    },
                  },
                },
                select: {
                  personId: true,
                  position: {
                    select: {
                      serviceId: true,
                      event: {
                        select: { appointment: { select: { startsAt: true } } },
                      },
                    },
                  },
                },
              }),
            ]);
            const absent = new Set(absences.map(({ personId }) => personId));
            const wishes = new Map(
              preferences.map((row) => [row.personId, row]),
            );
            const totals = new Map<string, { recent: number; month: number }>();
            for (const { personId, position: assigned } of assignments) {
              const starts = assigned.event.appointment.startsAt;
              const counts = totals.get(personId) ?? { recent: 0, month: 0 };
              if (starts >= eightWeeksAgo && starts < now) counts.recent++;
              if (
                assigned.serviceId === position.serviceId &&
                dayOf(starts).startsWith(eventMonth)
              )
                counts.month++;
              totals.set(personId, counts);
            }
            return people
              .map((person) => {
                const monthlyLimit =
                  wishes.get(person.id)?.monthlyLimit ?? null;
                const counts = totals.get(person.id);
                return {
                  ...personLabel(person),
                  hasOverlap: busy.has(person.id),
                  absent: absent.has(person.id),
                  preference: wishes.get(person.id)?.preference ?? null,
                  monthlyLimit,
                  acceptedLastEightWeeks: counts?.recent ?? 0,
                  aboveMonthlyLimit:
                    monthlyLimit !== null &&
                    (counts?.month ?? 0) >= monthlyLimit,
                };
              })
              .sort(compareAvailability);
          },
          now: () => new Date(),
        },
      ),
    mine: (actor) => listPersonalServices(db, actor),
    previewLink: (token) => previewPersonalService(db, token),
  };
}
