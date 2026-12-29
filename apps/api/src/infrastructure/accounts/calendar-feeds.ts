import { randomBytes } from "node:crypto";
import { assertWritable, UseCaseError } from "@gemeinde/foundation";
import {
  calendarFeedStart,
  canReadCalendar,
  renderCalendar,
} from "@gemeinde/backend/accounts";
import { agendaItems } from "@gemeinde/contracts/agenda";
import type {
  calendarFeedCommands,
  calendarFeedQueries,
} from "@gemeinde/contracts/accounts";
import type { z } from "zod";
import type { Prisma } from "@prisma/client";
import {
  allows,
  principal,
  type Access,
  type Actor,
  type Effective,
} from "../../access";
import { features, type AppConfig } from "../../config";
import type { Database } from "../../database";
import { activeMemberships, digest } from "../../primitives";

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
const groupInfo = {
  select: { name: true, id: true, campusId: true, archivedAt: true },
} as const;
const byStart = { appointment: { startsAt: "asc" } } as const;

interface CalendarDeps {
  readonly db: Database;
  readonly access: Access;
  readonly config: AppConfig;
  readonly verify: (actor: Actor) => () => Promise<void>;
}
type Subscription = NonNullable<Awaited<ReturnType<typeof findSubscription>>>;

/** A subscription keeps the rights its person has now, not those of the creator. */
const rightsPrincipal = (rights: Effective[]) => ({
  simulation: false,
  allows: (
    permission: Parameters<typeof allows>[1],
    at?: Parameters<typeof allows>[2],
  ) => allows(rights, permission, at),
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
function accountsWrite<T>(
  deps: CalendarDeps,
  actor: Actor,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return deps.db.writeOwned(
    "accounts",
    actor.personId,
    work,
    deps.verify(actor),
  );
}

async function requireReadableGroup(
  tx: Prisma.TransactionClient,
  actor: Actor,
  eventGroupId: string,
) {
  const group = await tx.eventGroup.findFirst({
    where: { id: eventGroupId, archivedAt: null },
  });
  if (!group || !canReadCalendar(principal(actor), target(group)))
    throw UseCaseError.forbidden(calendarForbidden);
}

function issue(deps: CalendarDeps, actor: Actor, eventGroupId: string | null) {
  return accountsWrite(deps, actor, async (tx) => {
    assertWritable(actor);
    if (eventGroupId) await requireReadableGroup(tx, actor, eventGroupId);
    const token = randomBytes(32).toString("base64url");
    const row = await tx.calendarFeedToken.create({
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
      url: new URL(`/api/calendar/feeds/${token}.ics`, deps.config.env.APP_URL)
        .href,
    };
  });
}

function revoke(deps: CalendarDeps, actor: Actor, id: string) {
  return accountsWrite(deps, actor, async (tx) => {
    assertWritable(actor);
    const row = await tx.calendarFeedToken.findFirst({
      where: { id, accountId: actor.accountId, personId: actor.personId },
    });
    if (!row) throw UseCaseError.notFound(calendarMissing);
    if (!row.revokedAt)
      await tx.calendarFeedToken.update({
        where: { id },
        data: { revokedAt: new Date() },
      });
    return { ok: true as const };
  });
}

async function list(db: Database, actor: Actor) {
  assertWritable(actor);
  const rows = await db.readClient("accounts").calendarFeedToken.findMany({
    where: {
      accountId: actor.accountId,
      personId: actor.personId,
      revokedAt: null,
    },
    include: { eventGroup: groupInfo },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(feedInfo);
}

async function singleEvent(db: Database, actor: Actor, id: string) {
  const event = await db.readClient("accounts").event.findFirst({
    where: { ...active, id },
    include: eventDetails,
  });
  if (!event) throw UseCaseError.notFound(calendarMissing);
  if (!canReadCalendar(principal(actor), target(event.eventGroup)))
    throw UseCaseError.forbidden(calendarForbidden);
  return renderCalendar([appointment(event)], new Date());
}

/** The active subscription of a token whose account still belongs to its person. */
async function findSubscription(db: Database, token: string) {
  const subscription = await db
    .readClient("accounts")
    .calendarFeedToken.findFirst({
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
  if (!subscription || subscription.account.personId !== subscription.personId)
    throw UseCaseError.notFound(calendarMissing);
  return subscription;
}

function feedPeriod(now: Date) {
  return { ...active.appointment, endsAt: { gte: calendarFeedStart(now) } };
}

/** All appointments of the subscribed event group, if the person may still read it. */
async function groupFeed(
  deps: CalendarDeps,
  subscription: Subscription,
  eventGroup: NonNullable<Subscription["eventGroup"]>,
  now: Date,
) {
  const rights = await deps.access.resolve(
    subscription.personId,
    undefined,
    true,
  );
  if (
    eventGroup.archivedAt ||
    !canReadCalendar(rightsPrincipal(rights), target(eventGroup))
  )
    throw UseCaseError.notFound(calendarMissing);
  const events = await deps.db.readClient("accounts").event.findMany({
    where: {
      ...active,
      appointment: feedPeriod(now),
      eventGroupId: eventGroup.id,
    },
    include: eventDetails,
    orderBy: byStart,
  });
  return renderCalendar(
    events.map((event) => appointment(event)),
    now,
  );
}

function personalEvents(db: Database, personId: string, now: Date) {
  const assignments = {
    personId,
    supersededAt: null,
    OR: [
      { state: "ACCEPTED" as const },
      { state: "REQUESTED" as const, expiresAt: { gt: now } },
    ],
  };
  return db.readClient("accounts").event.findMany({
    where: {
      ...active,
      appointment: feedPeriod(now),
      OR: [
        {
          positions: {
            some: { archivedAt: null, attempts: { some: assignments } },
          },
        },
        ...(features.modules.agenda
          ? [
              {
                agenda: {
                  items: { array_contains: [{ tasks: [{ personId }] }] },
                },
              },
            ]
          : []),
      ],
    },
    include: {
      ...eventDetails,
      agenda: features.modules.agenda && { select: { items: true } },
      positions: {
        where: { archivedAt: null, attempts: { some: assignments } },
        select: { service: { select: { name: true } } },
      },
    },
    orderBy: byStart,
  });
}

type PersonalEvent = Awaited<ReturnType<typeof personalEvents>>[number];

/** The appointment with the person's services and agenda tasks as description. */
function personalAppointment(event: PersonalEvent, personId: string) {
  const tasks = agendaItems
    .parse(event.agenda?.items ?? [])
    .flatMap(({ tasks }) =>
      tasks
        .filter((task) => task.personId === personId)
        .map(({ title }) => title),
    );
  const services = event.positions.map(({ service }) => service.name);
  return appointment(event, [...services, ...tasks].join("\n"));
}

/** Meetings of the groups that the person belongs to today. */
async function personalMeetings(db: Database, personId: string, now: Date) {
  const meetings = await db.readClient("accounts").meeting.findMany({
    where: {
      archivedAt: null,
      endsAt: { gte: calendarFeedStart(now) },
      group: {
        state: { not: "ARCHIVED" },
        memberships: { some: { ...activeMemberships(), personId } },
      },
    },
    select: {
      id: true,
      title: true,
      location: true,
      startsAt: true,
      endsAt: true,
      revision: true,
      group: { select: { name: true } },
    },
    orderBy: { startsAt: "asc" },
  });
  return meetings.map(({ group, ...meeting }) => ({
    ...meeting,
    description: group.name,
  }));
}

async function read(deps: CalendarDeps, token: string) {
  const subscription = await findSubscription(deps.db, token);
  const now = new Date();
  if (subscription.eventGroup)
    return groupFeed(deps, subscription, subscription.eventGroup, now);
  const { personId } = subscription;
  const [events, meetings] = await Promise.all([
    personalEvents(deps.db, personId, now),
    personalMeetings(deps.db, personId, now),
  ]);
  return renderCalendar(
    [
      ...events.map((event) => personalAppointment(event, personId)),
      ...meetings,
    ],
    now,
  );
}

type Command<Kind extends keyof typeof calendarFeedCommands> = z.output<
  (typeof calendarFeedCommands)[Kind]
>;
type Query<Kind extends keyof typeof calendarFeedQueries> = z.output<
  (typeof calendarFeedQueries)[Kind]
>;

export function createCalendarFeeds(
  db: Database,
  access: Access,
  config: AppConfig,
  verify: (actor: Actor) => () => Promise<void>,
) {
  const deps: CalendarDeps = { db, access, config, verify };
  return {
    issue: (actor: Actor, { input }: Command<"issue">) =>
      issue(deps, actor, input.eventGroupId),
    revoke: (actor: Actor, { feedId }: Command<"revoke">) =>
      revoke(deps, actor, feedId),
    list: (actor: Actor) => list(db, actor),
    event: (actor: Actor, { eventId }: Query<"event">) =>
      singleEvent(db, actor, eventId),
    /** The subscribed calendar; the caller limits the attempts. */
    read: ({ token }: Query<"read">) => read(deps, token),
  };
}
export type CalendarFeedUseCases = ReturnType<typeof createCalendarFeeds>;
