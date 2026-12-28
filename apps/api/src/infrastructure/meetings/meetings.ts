import {
  archiveMeeting,
  createMeeting,
  extendMeetingSeries,
  listMeetings,
  updateMeeting,
  type MeetingReads,
  type MeetingTransaction,
} from "@gemeinde/backend/meetings";
import { recurrenceInput } from "@gemeinde/contracts/events";
import type {
  MeetingsArchiveCommand,
  MeetingsCreateCommand,
  MeetingsListQuery,
  MeetingsUpdateCommand,
} from "@gemeinde/contracts/meetings";
import { systemClock } from "@gemeinde/foundation";
import type { Meeting, MeetingSeries, Prisma } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database, DatabaseReadClient } from "../../database";
import type { Mail } from "../../mail";
import { activeMemberships, dateLabel, dateObject } from "../../primitives";
import { writeCheck, type WriteDeps } from "../write-transaction";

type Tx = Prisma.TransactionClient;

const eventSelect = {
  id: true,
  eventGroupId: true,
  appointment: { select: { title: true } },
  eventGroup: { select: { campusId: true } },
} satisfies Prisma.EventSelect;
const linkedEvent = ({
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

async function loadGroup(db: DatabaseReadClient, id: string) {
  const group = await db.group.findUnique({
    where: { id },
    select: {
      id: true,
      campusId: true,
      state: true,
      type: { select: { purpose: true } },
    },
  });
  if (!group) return null;
  const { type, ...rest } = group;
  return { ...rest, purpose: type.purpose };
}

const seriesMeeting = ({ occurrenceDate, archivedAt, ...row }: Meeting) => ({
  ...row,
  date: occurrenceDate && dateLabel(occurrenceDate),
  archived: archivedAt !== null,
});
const storedSeries = (row: MeetingSeries) => ({
  ...row,
  rule: recurrenceInput.parse(row.rule),
});

/** Reads and writes of a series and its meetings. */
function seriesStore(tx: Tx) {
  return {
    async createSeries(groupId, { title, location, rule }) {
      return storedSeries(
        await tx.meetingSeries.create({
          data: { groupId, title, location, rule: recurrenceInput.parse(rule) },
        }),
      );
    },
    async loadSeries(id) {
      const series = await tx.meetingSeries.findFirst({
        where: { id, archivedAt: null },
      });
      return series && storedSeries(series);
    },
    async changeSeries({ id, title, location, rule }) {
      await tx.meetingSeries.update({
        where: { id },
        data: { title, location, rule: recurrenceInput.parse(rule) },
      });
    },
    async endSeries(id) {
      await tx.meetingSeries.update({
        where: { id },
        data: { archivedAt: new Date() },
      });
    },
    async seriesMeetings(seriesId) {
      const rows = await tx.meeting.findMany({
        where: { seriesId },
        orderBy: { startsAt: "asc" },
      });
      return rows.map(seriesMeeting);
    },
    addToSeries: ({ id, groupId }, { date, ...meeting }) =>
      tx.meeting.create({
        data: {
          title: meeting.title,
          location: meeting.location,
          startsAt: meeting.startsAt,
          endsAt: meeting.endsAt,
          groupId,
          seriesId: id,
          occurrenceDate: dateObject(date),
        },
        select: { id: true },
      }),
    async replaceInSeries({ id, date, archived, ...meeting }) {
      await tx.meeting.update({
        where: { id },
        data: {
          title: meeting.title,
          location: meeting.location,
          startsAt: meeting.startsAt,
          endsAt: meeting.endsAt,
          occurrenceDate: date && dateObject(date),
          archivedAt: archived ? new Date() : null,
          revision: { increment: 1 },
        },
      });
    },
  } satisfies Partial<MeetingTransaction>;
}

function store(tx: Tx): MeetingTransaction {
  return {
    ...seriesStore(tx),
    loadGroup: (id) => loadGroup(tx, id),
    async loadMeeting(id) {
      const row = await tx.meeting.findFirst({
        where: { id, archivedAt: null },
        include: { series: { select: { archivedAt: true } } },
      });
      if (!row) return null;
      const { series, ...meeting } = row;
      return {
        ...seriesMeeting(meeting),
        seriesId: series && !series.archivedAt ? meeting.seriesId : null,
      };
    },
    async loadEvent(id) {
      const event = await tx.event.findFirst({
        where: { id, archivedAt: null },
        select: eventSelect,
      });
      return event && linkedEvent(event);
    },
    create: (groupId, meeting) =>
      tx.meeting.create({
        data: { ...meeting, groupId },
        select: { id: true },
      }),
    async change(id, change) {
      await tx.meeting.update({
        where: { id },
        data: { ...change, revision: { increment: 1 } },
      });
    },
    async archive(id, detached) {
      await tx.meeting.update({
        where: { id },
        data: {
          archivedAt: new Date(),
          detached,
          revision: { increment: 1 },
        },
      });
    },
  };
}

function reads(db: Database, personId: string): MeetingReads {
  const client = db.readClient("meetings");
  return {
    async loadGroup(id) {
      const group = await loadGroup(client, id);
      if (!group) return null;
      const membership = await client.membership.findFirst({
        where: { ...activeMemberships(), groupId: id, personId },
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
        select: {
          id: true,
          title: true,
          location: true,
          startsAt: true,
          endsAt: true,
          revision: true,
          detached: true,
          event: { select: eventSelect },
          series: { select: { rule: true, archivedAt: true } },
        },
        orderBy: [{ startsAt: order }, { id: order }],
        skip: offset,
        take: limit,
      });
      return rows.map(({ event, series, detached, ...meeting }) => {
        const active = series && !series.archivedAt;
        return {
          ...meeting,
          event: event && linkedEvent(event),
          rule: active ? recurrenceInput.parse(series.rule) : null,
          detached: detached && !!active,
        };
      });
    },
  };
}

/** Extends every active series; one transaction each. */
async function extendAll(db: Database) {
  const active = await db.readClient("meetings").meetingSeries.findMany({
    where: { archivedAt: null },
    select: { id: true },
  });
  for (const { id } of active)
    await db.writeOwned("meetings", null, (tx) =>
      extendMeetingSeries(id, store(tx), systemClock.now()),
    );
}

export function createMeetingUseCases(
  db: Database,
  auth: Auth,
  access: Access,
  mail: Mail,
) {
  const deps: WriteDeps = { db, auth, access };
  const writes = (actor: Actor) => ({
    ...systemClock,
    inTransaction: <T>(work: (tx: MeetingTransaction) => Promise<T>) =>
      db.writeOwned(
        "meetings",
        actor.personId,
        (tx) => work(store(tx)),
        writeCheck(deps, actor),
      ),
  });
  return {
    onApplicationBootstrap: () => mail.dailyMeetingSeries(() => extendAll(db)),
    create: (actor: Actor, command: MeetingsCreateCommand) =>
      createMeeting(principal(actor), command, writes(actor)),
    update: (actor: Actor, command: MeetingsUpdateCommand) =>
      updateMeeting(principal(actor), command, writes(actor)),
    archive: (actor: Actor, command: MeetingsArchiveCommand) =>
      archiveMeeting(principal(actor), command, writes(actor)),
    list: (actor: Actor, query: MeetingsListQuery) =>
      listMeetings(principal(actor), query, reads(db, actor.personId)),
  };
}
export type MeetingUseCases = ReturnType<typeof createMeetingUseCases>;
