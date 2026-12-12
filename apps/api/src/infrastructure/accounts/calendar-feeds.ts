import { randomBytes } from "node:crypto";
import { assertWritable, UseCaseError } from "@gemeinde/foundation";
import { renderCalendar } from "@gemeinde/backend/accounts";
import { agendaItems } from "@gemeinde/contracts/agenda";
import type { Prisma } from "@prisma/client";
import { allows, type Access, type Actor } from "../../access";
import type { CalendarFeedUseCases } from "../../account-reads";
import type { AppConfig } from "../../config";
import type { Database } from "../../database";
import { digest } from "../../primitives";

const calendarMissing = "Der Kalender wurde nicht gefunden.";
const calendarForbidden = "Für diesen Kalender fehlt die Berechtigung.";
const active = {
  archivedAt: null,
  appointment: { archivedAt: null },
  eventGroup: { archivedAt: null },
} as const;
const eventDetails = {
  appointment: { include: { venue: true } },
  eventGroup: true,
} as const;
type Event = Prisma.EventGetPayload<{ include: typeof eventDetails }>;
const target = (group: { id: string; campusId: string }) => ({
  eventGroupId: group.id,
  campusId: group.campusId,
});
function appointment({ appointment }: Event, description?: string) {
  const { id, title, startsAt, endsAt, revision, venue } = appointment;
  return {
    id,
    title,
    startsAt,
    endsAt,
    revision,
    description,
    location: [venue.name, venue.room, venue.address]
      .filter(Boolean)
      .join(" · "),
  };
}
function feedInfo(row: {
  id: string;
  createdAt: Date;
  eventGroupId: string | null;
  eventGroup: { name: string } | null;
}) {
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    eventGroupId: row.eventGroupId,
    eventGroupName: row.eventGroup?.name ?? null,
  };
}
export function createCalendarFeeds(
  db: Database,
  access: Access,
  config: AppConfig,
  verify: (actor: Actor) => () => Promise<void>,
): CalendarFeedUseCases {
  const tx = db.readClient("accounts");
  const groupInfo = {
    select: { name: true, id: true, campusId: true, archivedAt: true },
  } as const;
  return {
    issue: (actor, eventGroupId) =>
      db.writeOwned(
        "accounts",
        actor.personId,
        async (write) => {
          assertWritable(actor);
          if (eventGroupId) {
            const group = await write.eventGroup.findFirst({
              where: { id: eventGroupId, archivedAt: null },
            });
            if (!group || !allows(actor.rights, "calendar.read", target(group)))
              throw UseCaseError.forbidden(calendarForbidden);
          }
          const token = randomBytes(32).toString("base64url");
          const row = await write.calendarFeedToken.create({
            data: {
              accountId: actor.accountId,
              personId: actor.personId,
              eventGroupId,
              digest: digest(token),
            },
            include: { eventGroup: groupInfo },
          });
          return {
            ...feedInfo(row),
            url: new URL(`/api/calendar/feeds/${token}.ics`, config.env.APP_URL)
              .href,
          };
        },
        verify(actor),
      ),
    revoke: (actor, id) =>
      db.writeOwned(
        "accounts",
        actor.personId,
        async (write) => {
          assertWritable(actor);
          const row = await write.calendarFeedToken.findFirst({
            where: { id, accountId: actor.accountId, personId: actor.personId },
          });
          if (!row) throw UseCaseError.notFound(calendarMissing);
          if (!row.revokedAt)
            await write.calendarFeedToken.update({
              where: { id },
              data: { revokedAt: new Date() },
            });
          return { ok: true };
        },
        verify(actor),
      ),
    async list(actor) {
      assertWritable(actor);
      const rows = await tx.calendarFeedToken.findMany({
        where: {
          accountId: actor.accountId,
          personId: actor.personId,
          revokedAt: null,
        },
        include: { eventGroup: groupInfo },
        orderBy: { createdAt: "desc" },
      });
      return rows.map(feedInfo);
    },
    async event(actor, id) {
      const event = await tx.event.findFirst({
        where: { ...active, id },
        include: eventDetails,
      });
      if (!event) throw UseCaseError.notFound(calendarMissing);
      if (!allows(actor.rights, "calendar.read", target(event.eventGroup)))
        throw UseCaseError.forbidden(calendarForbidden);
      return renderCalendar([appointment(event)], new Date());
    },
    async read(token) {
      const subscription = await tx.calendarFeedToken.findFirst({
        where: {
          digest: digest(token),
          revokedAt: null,
          account: { archivedAt: null, person: { archivedAt: null } },
        },
        include: {
          eventGroup: groupInfo,
          account: { select: { personId: true } },
        },
      });
      if (
        !subscription ||
        subscription.account.personId !== subscription.personId
      )
        throw UseCaseError.notFound(calendarMissing);
      const now = new Date();
      const period = {
        ...active.appointment,
        endsAt: { gte: new Date(+now - 30 * 86400000) },
      };
      if (subscription.eventGroup) {
        const { eventGroup } = subscription;
        if (
          eventGroup.archivedAt ||
          !allows(
            await access.resolve(subscription.personId, undefined, true),
            "calendar.read",
            target(eventGroup),
          )
        )
          throw UseCaseError.notFound(calendarMissing);
        const events = await tx.event.findMany({
          where: {
            ...active,
            appointment: period,
            eventGroupId: eventGroup.id,
          },
          include: eventDetails,
          orderBy: { appointment: { startsAt: "asc" } },
        });
        return renderCalendar(
          events.map((event) => appointment(event)),
          now,
        );
      }
      const personId = subscription.personId;
      const assignments = {
        personId,
        supersededAt: null,
        OR: [
          { state: "ACCEPTED" as const },
          { state: "REQUESTED" as const, expiresAt: { gt: now } },
        ],
      };
      const events = await tx.event.findMany({
        where: {
          ...active,
          appointment: period,
          OR: [
            {
              positions: {
                some: { archivedAt: null, attempts: { some: assignments } },
              },
            },
            {
              agenda: {
                items: { array_contains: [{ tasks: [{ personId }] }] },
              },
            },
          ],
        },
        include: {
          ...eventDetails,
          agenda: { select: { items: true } },
          positions: {
            where: { archivedAt: null, attempts: { some: assignments } },
            select: { service: { select: { name: true } } },
          },
        },
        orderBy: { appointment: { startsAt: "asc" } },
      });
      return renderCalendar(
        events.map((event) => {
          const tasks = agendaItems
            .parse(event.agenda?.items ?? [])
            .flatMap(({ tasks }) =>
              tasks
                .filter((task) => task.personId === personId)
                .map(({ title }) => title),
            );
          return appointment(
            event,
            [
              ...event.positions.map(({ service }) => service.name),
              ...tasks,
            ].join("\n"),
          );
        }),
        now,
      );
    },
  };
}
