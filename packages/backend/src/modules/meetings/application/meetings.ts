import {
  calendarPermissions,
  type Permission,
} from "@gemeinde/contracts/access";
import type { GroupInput, GroupTypeInput } from "@gemeinde/contracts/groups";
import {
  meetingsArchiveCommand,
  meetingsCreateCommand,
  meetingsListQuery,
  meetingsUpdateCommand,
  type Meeting,
  type MeetingInput,
  type MeetingPage,
  type MeetingsArchiveCommand,
  type MeetingsCreateCommand,
  type MeetingsListQuery,
  type MeetingsUpdateCommand,
} from "@gemeinde/contracts/meetings";
import {
  assertPeriod,
  assertRevision,
  assertWritable,
  changedRule,
  dayDifference,
  pageWindow,
  parishDay,
  parseInput,
  requireFound,
  requirePermission,
  slicePage,
  UseCaseError,
  type Clock,
  type Principal,
} from "@gemeinde/foundation";
import {
  planSeries,
  upcomingMeetings,
  type MeetingSeries,
  type PlannedMeeting,
  type SeriesMeeting,
} from "../domain/series-plan.js";

const edit = "meeting.edit";
const read = "meeting.read";
const meetingPageSize = 20;
/** Long enough for a camp or a course that runs for some weeks. */
const maxMeetingDays = 31;

type Target = {
  groupIds?: string[];
  campusId?: string | null;
  eventGroupId?: string;
};
export type MeetingActor = Principal<Permission, Target>;
export type MeetingGroup = {
  id: string;
  campusId: string | null;
  state: GroupInput["state"];
  purpose: GroupTypeInput["purpose"];
};
export type LinkedEvent = {
  id: string;
  title: string;
  eventGroupId: string;
  campusId: string;
};
type MeetingFields = Omit<MeetingInput, "rule" | "startsAt" | "endsAt"> & {
  startsAt: Date;
  endsAt: Date;
};
export type StoredMeeting = SeriesMeeting & {
  groupId: string;
  eventId: string | null;
  revision: number;
  /** Null for single meetings and after the series ended. */
  seriesId: string | null;
};
export type StoredSeries = MeetingSeries & { id: string; groupId: string };

export interface MeetingTransaction {
  loadGroup(id: string): Promise<MeetingGroup | null>;
  /** Archived meetings count as missing. */
  loadMeeting(id: string): Promise<StoredMeeting | null>;
  /** Archived events count as missing. */
  loadEvent(id: string): Promise<LinkedEvent | null>;
  create(groupId: string, meeting: MeetingFields): Promise<{ id: string }>;
  change(
    id: string,
    change: MeetingFields & { detached: boolean },
  ): Promise<void>;
  archive(id: string, detached: boolean): Promise<void>;
  createSeries(groupId: string, series: MeetingSeries): Promise<StoredSeries>;
  /** Null once the series ended. */
  loadSeries(id: string): Promise<StoredSeries | null>;
  changeSeries(series: StoredSeries): Promise<void>;
  endSeries(id: string): Promise<void>;
  /** All meetings of the series, also archived ones. */
  seriesMeetings(seriesId: string): Promise<SeriesMeeting[]>;
  addToSeries(
    series: StoredSeries,
    meeting: PlannedMeeting,
  ): Promise<{ id: string }>;
  replaceInSeries(meeting: SeriesMeeting): Promise<void>;
}
type SeriesTransaction = Pick<
  MeetingTransaction,
  "seriesMeetings" | "addToSeries" | "replaceInSeries"
>;
interface MeetingWrites extends Clock {
  inTransaction<T>(work: (tx: MeetingTransaction) => Promise<T>): Promise<T>;
}
export type ListedMeeting = Omit<Meeting, "event" | "startsAt" | "endsAt"> & {
  startsAt: Date;
  endsAt: Date;
  event: LinkedEvent | null;
};
export interface MeetingReads {
  /** `isMember` tells whether the actor belongs to the group today. */
  loadGroup(id: string): Promise<(MeetingGroup & { isMember: boolean }) | null>;
  listMeetings(
    groupId: string,
    selection: { past: boolean; offset: number; limit: number },
  ): Promise<ListedMeeting[]>;
}

const target = ({ id, campusId }: MeetingGroup) => ({
  groupIds: [id],
  campusId,
});
/** Ended groups keep their meetings but get no new ones. */
const takesMeetings = ({ state, purpose }: MeetingGroup) =>
  purpose !== "USER" && (state === "DRAFT" || state === "ACTIVE");

function assertTakesMeetings(group: MeetingGroup) {
  if (!takesMeetings(group))
    throw UseCaseError.invalid(
      "Treffen planst du nur für laufende Gruppen, nicht für Benutzergruppen.",
    );
}

const maySeeEvent = (actor: MeetingActor, event: LinkedEvent) =>
  calendarPermissions.some((permission) =>
    actor.allows(permission, {
      eventGroupId: event.eventGroupId,
      campusId: event.campusId,
    }),
  );

async function assertEvent(
  actor: MeetingActor,
  tx: MeetingTransaction,
  eventId: string | null,
) {
  if (!eventId) return;
  const event = requireFound(await tx.loadEvent(eventId));
  if (!maySeeEvent(actor, event)) throw UseCaseError.notFound();
}

function meetingFields({
  title,
  location,
  startsAt,
  endsAt,
  eventId,
}: MeetingInput): MeetingFields {
  const period = { startsAt: new Date(startsAt), endsAt: new Date(endsAt) };
  assertPeriod(period.startsAt, period.endsAt, { maxDays: maxMeetingDays });
  return { title, location, eventId, ...period };
}

function assertUpcoming(series: MeetingSeries, now: Date) {
  if (!upcomingMeetings(series, now).length)
    throw UseCaseError.invalid(
      "Nach dieser Wiederholung findet im nächsten Jahr kein Treffen statt.",
    );
}

/** Brings the stored meetings in line with the rule of their series. */
async function applySeries(
  tx: SeriesTransaction,
  series: StoredSeries,
  now: Date,
  movedDays = 0,
) {
  const { changed, added } = planSeries(
    series,
    await tx.seriesMeetings(series.id),
    now,
    movedDays,
  );
  for (const meeting of changed) await tx.replaceInSeries(meeting);
  const ids: string[] = [];
  for (const meeting of added)
    ids.push((await tx.addToSeries(series, meeting)).id);
  return ids;
}

export async function createMeeting(
  actor: MeetingActor,
  command: MeetingsCreateCommand,
  port: MeetingWrites,
) {
  assertWritable(actor);
  const { groupId, input } = parseInput(meetingsCreateCommand, command);
  return port.inTransaction(async (tx) => {
    const group = requireFound(await tx.loadGroup(groupId));
    requirePermission(actor, edit, target(group));
    assertTakesMeetings(group);
    const { rule, title, location } = input;
    if (!rule) {
      const fields = meetingFields(input);
      await assertEvent(actor, tx, input.eventId);
      return tx.create(groupId, fields);
    }
    if (input.eventId)
      throw UseCaseError.invalid(
        "Ein Event verknüpfst du nur mit einem einzelnen Treffen.",
      );
    const now = port.now();
    assertUpcoming({ title, location, rule }, now);
    const series = await tx.createSeries(groupId, { title, location, rule });
    const [first] = await applySeries(tx, series, now);
    return { id: requireFound(first) };
  });
}

/** Loads a meeting that the actor may change, with its group. */
async function loadEditable(
  actor: MeetingActor,
  tx: MeetingTransaction,
  meetingId: string,
) {
  const meeting = requireFound(await tx.loadMeeting(meetingId));
  const group = requireFound(await tx.loadGroup(meeting.groupId));
  requirePermission(actor, edit, target(group));
  return { meeting, group };
}

/** The active series that an upcoming meeting still stands for. */
async function loadSeriesOf(
  tx: MeetingTransaction,
  meeting: StoredMeeting,
  now: Date,
) {
  const series = meeting.seriesId && (await tx.loadSeries(meeting.seriesId));
  if (!series || meeting.startsAt <= now)
    throw UseCaseError.conflict(
      "Von diesem Treffen aus lässt sich die Serie nicht mehr ändern.",
    );
  return series;
}

async function updateSeries(
  tx: MeetingTransaction,
  meeting: StoredMeeting,
  input: MeetingInput,
  now: Date,
) {
  const series = await loadSeriesOf(tx, meeting, now);
  if (meeting.detached || !meeting.date)
    throw UseCaseError.conflict(
      "Dieses Treffen wurde einzeln geändert. Ändere die Serie über ein anderes Treffen.",
    );
  const { title, location, startsAt, endsAt } = meetingFields(input);
  const rule = changedRule(series.rule, {
    date: meeting.date,
    next: { startsAt, endsAt },
    scope: "all",
    explicit: input.rule,
  });
  // An explicit rule names its own days, so removed weeks keep their slots.
  const movedDays = input.rule
    ? 0
    : dayDifference(meeting.date, parishDay(startsAt));
  const next = { ...series, title, location, rule };
  assertUpcoming(next, now);
  await tx.changeSeries(next);
  await applySeries(tx, next, now, movedDays);
}

export async function updateMeeting(
  actor: MeetingActor,
  command: MeetingsUpdateCommand,
  port: MeetingWrites,
) {
  assertWritable(actor);
  const { meetingId, input } = parseInput(meetingsUpdateCommand, command);
  await port.inTransaction(async (tx) => {
    const { meeting, group } = await loadEditable(actor, tx, meetingId);
    assertTakesMeetings(group);
    assertRevision(meeting.revision, input.revision);
    if (input.scope === "all")
      return updateSeries(tx, meeting, input, port.now());
    const fields = meetingFields(input);
    // A link that somebody else set stays, even to an event hidden here.
    if (input.eventId !== meeting.eventId)
      await assertEvent(actor, tx, input.eventId);
    await tx.change(meetingId, {
      ...fields,
      detached: meeting.seriesId !== null,
    });
  });
  return { ok: true as const };
}

export async function archiveMeeting(
  actor: MeetingActor,
  command: MeetingsArchiveCommand,
  port: MeetingWrites,
) {
  assertWritable(actor);
  const { meetingId, scope } = parseInput(meetingsArchiveCommand, command);
  await port.inTransaction(async (tx) => {
    const { meeting } = await loadEditable(actor, tx, meetingId);
    if (scope === "single")
      return tx.archive(meetingId, meeting.seriesId !== null);
    const now = port.now();
    const series = await loadSeriesOf(tx, meeting, now);
    await tx.endSeries(series.id);
    for (const item of await tx.seriesMeetings(series.id))
      if (item.startsAt > now && !item.archived)
        await tx.archive(item.id, item.detached);
  });
  return { ok: true as const };
}

export async function listMeetings(
  actor: MeetingActor,
  query: MeetingsListQuery,
  port: MeetingReads,
): Promise<MeetingPage> {
  const { groupId, filter } = parseInput(meetingsListQuery, query);
  const group = requireFound(await port.loadGroup(groupId));
  const canEdit = actor.allows(edit, target(group));
  const canRead =
    canEdit || group.isMember || actor.allows(read, target(group));
  if (!canRead)
    return { canRead, canEdit: false, meetings: [], hasMore: false };
  const { items, hasMore } = slicePage(
    await port.listMeetings(groupId, {
      past: filter.period === "past",
      ...pageWindow((filter.page - 1) * meetingPageSize, meetingPageSize),
    }),
    meetingPageSize,
  );
  return {
    canRead,
    canEdit: canEdit && takesMeetings(group),
    meetings: items.map(({ startsAt, endsAt, event, ...meeting }) => ({
      ...meeting,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      event: event && {
        id: event.id,
        title: maySeeEvent(actor, event) ? event.title : null,
      },
    })),
    hasMore,
  };
}

/** Daily: adds the meetings that came within reach of an active series. */
export async function extendMeetingSeries(
  seriesId: string,
  tx: SeriesTransaction & Pick<MeetingTransaction, "loadGroup" | "loadSeries">,
  now: Date,
) {
  const series = await tx.loadSeries(seriesId);
  const group = series && (await tx.loadGroup(series.groupId));
  if (!group || !takesMeetings(group)) return [];
  return applySeries(tx, series, now);
}
