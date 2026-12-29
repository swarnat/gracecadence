import {
  archiveMeeting,
  createMeeting,
  extendMeetingSeries,
  listCalendarMeetings,
  listMeetings,
  listPlannableGroups,
  updateMeeting,
  type MeetingTransaction,
} from "@gemeinde/backend/meetings";
import { recurrenceInput } from "@gemeinde/contracts/events";
import type {
  MeetingsArchiveCommand,
  MeetingsCreateCommand,
  MeetingsListCalendarQuery,
  MeetingsListQuery,
  MeetingsUpdateCommand,
} from "@gemeinde/contracts/meetings";
import { systemClock } from "@gemeinde/foundation";
import type { Meeting, MeetingSeries, Prisma } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { Mail } from "../../mail";
import { dateLabel, dateObject } from "../../primitives";
import { writeCheck, type WriteDeps } from "../write-transaction";
import { eventSelect, linkedEvent, loadGroup, meetingReads } from "./reads";

type Tx = Prisma.TransactionClient;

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
    async releaseSlots(ids) {
      await tx.meeting.updateMany({
        where: { id: { in: ids } },
        data: { occurrenceDate: null },
      });
    },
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
      listMeetings(principal(actor), query, meetingReads(db, actor)),
    listGroups: (actor: Actor) =>
      listPlannableGroups(principal(actor), meetingReads(db, actor)),
    listCalendar: (actor: Actor, query: MeetingsListCalendarQuery) =>
      listCalendarMeetings(principal(actor), query, meetingReads(db, actor)),
  };
}
export type MeetingUseCases = ReturnType<typeof createMeetingUseCases>;
