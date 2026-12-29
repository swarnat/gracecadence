import type { MeetingReads } from "@gemeinde/backend/meetings";
import { meetingPermissions } from "@gemeinde/contracts/access";
import { recurrenceInput } from "@gemeinde/contracts/events";
import type { Prisma } from "@prisma/client";
import { groupWhere, scoped, scopesFor, type Actor } from "../../access";
import type { Database, DatabaseReadClient } from "../../database";
import { activeMemberships } from "../../primitives";

export const eventSelect = {
  id: true,
  eventGroupId: true,
  appointment: { select: { title: true } },
  eventGroup: { select: { campusId: true } },
} satisfies Prisma.EventSelect;
export const linkedEvent = ({
  id,
  eventGroupId,
  appointment,
  eventGroup,
}: Prisma.EventGetPayload<{ select: typeof eventSelect }>) => ({
  id,
  eventGroupId,
  title: appointment.title,
  campusId: eventGroup.campusId,
});

const groupSelect = {
  id: true,
  campusId: true,
  state: true,
  type: { select: { purpose: true } },
} satisfies Prisma.GroupSelect;
const groupRow = <
  Row extends Prisma.GroupGetPayload<{ select: typeof groupSelect }>,
>({
  type,
  ...group
}: Row) => ({ ...group, purpose: type.purpose });

export async function loadGroup(db: DatabaseReadClient, id: string) {
  const group = await db.group.findUnique({
    where: { id },
    select: groupSelect,
  });
  return group && groupRow(group);
}

/** Bookings that still count for a meeting, also declined ones. */
export const currentBookings = {
  where: { status: { not: "CANCELED" } },
  select: { status: true, resource: { select: { id: true, name: true } } },
  orderBy: { resource: { name: "asc" } },
} satisfies Prisma.Meeting$bookingsArgs;

const meetingSelect = {
  id: true,
  title: true,
  location: true,
  startsAt: true,
  endsAt: true,
  revision: true,
  detached: true,
  event: { select: eventSelect },
  series: { select: { rule: true, archivedAt: true } },
  bookings: currentBookings,
} satisfies Prisma.MeetingSelect;
function meetingRow({
  event,
  series,
  detached,
  bookings,
  ...meeting
}: Prisma.MeetingGetPayload<{ select: typeof meetingSelect }>) {
  const active = series && !series.archivedAt;
  return {
    ...meeting,
    event: event && linkedEvent(event),
    rule: active ? recurrenceInput.parse(series.rule) : null,
    detached: detached && !!active,
    resources: bookings.map(({ status, resource }) => ({
      ...resource,
      status,
    })),
  };
}

/** The membership that makes the person part of a group today. */
const ownMembership = (personId: string) => ({
  ...activeMemberships(),
  personId,
});

/** Groups whose meetings the actor may see; the use case checks them again. */
function readableGroups(actor: Actor): Prisma.GroupWhereInput {
  const { OR: byRight } = scoped<Prisma.GroupWhereInput>(
    meetingPermissions.flatMap((permission) => scopesFor(actor, permission)),
    {
      GROUP: (ids) => ({ id: { in: ids } }),
      CAMPUS: (ids) => ({ campusId: { in: ids } }),
    },
  );
  // Without a list, a global right reaches every group.
  if (!byRight) return {};
  return {
    OR: [...byRight, { memberships: { some: ownMembership(actor.personId) } }],
  };
}

export function meetingReads(
  db: Database,
  actor: Actor,
  /** Whether the parish uses resources; hides bookings otherwise. */
  withResources: boolean,
): MeetingReads {
  const client = db.readClient("meetings");
  const { personId } = actor;
  const shown = (row: Parameters<typeof meetingRow>[0]) => {
    const meeting = meetingRow(row);
    return withResources ? meeting : { ...meeting, resources: [] };
  };
  return {
    async loadGroup(id) {
      const group = await loadGroup(client, id);
      if (!group) return null;
      const membership = await client.membership.findFirst({
        where: { ...ownMembership(personId), groupId: id },
        select: { id: true },
      });
      return { ...group, isMember: membership !== null };
    },
    async listMeetings(groupId, { past, offset, limit }) {
      const now = new Date();
      const order = past ? "desc" : "asc";
      const rows = await client.meeting.findMany({
        where: {
          groupId,
          archivedAt: null,
          endsAt: past ? { lte: now } : { gt: now },
        },
        select: meetingSelect,
        orderBy: [{ startsAt: order }, { id: order }],
        skip: offset,
        take: limit,
      });
      return rows.map(shown);
    },
    async listGroups() {
      const groups = await client.group.findMany({
        where: groupWhere(actor, "meeting.edit"),
        select: { ...groupSelect, name: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      });
      return groups.map(groupRow);
    },
    async listCalendar({ from, to }) {
      const rows = await client.meeting.findMany({
        where: {
          archivedAt: null,
          startsAt: { lt: to },
          endsAt: { gt: from },
          group: { state: { not: "ARCHIVED" }, ...readableGroups(actor) },
        },
        select: {
          ...meetingSelect,
          group: {
            select: {
              ...groupSelect,
              name: true,
              memberships: {
                where: ownMembership(personId),
                select: { id: true },
                take: 1,
              },
            },
          },
        },
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      });
      return rows.map(({ group: { memberships, ...group }, ...meeting }) => ({
        ...shown(meeting),
        group: { ...groupRow(group), isMember: memberships.length > 0 },
      }));
    },
  };
}
