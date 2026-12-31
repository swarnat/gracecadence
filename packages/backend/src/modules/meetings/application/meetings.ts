import { isRunningParishGroup } from "@gemeinde/contracts/groups";
import {
  meetingsArchiveCommand,
  meetingsCreateCommand,
  meetingsUpdateCommand,
  type MeetingInput,
  type MeetingsArchiveCommand,
  type MeetingsCreateCommand,
  type MeetingsUpdateCommand,
} from "@gemeinde/contracts/meetings";
import {
  assertPeriod,
  assertRevision,
  assertWritable,
  changedRule,
  parishDay,
  parseInput,
  requireFound,
  requirePermission,
  slotMover,
  UseCaseError,
  type Clock,
} from "@gemeinde/foundation";
import {
  planSeries,
  upcomingMeetings,
  type MeetingSeries,
  type PlannedMeeting,
  type SeriesMeeting,
  type SeriesMove,
} from "../domain/series-plan.js";
import {
  chosenResources,
  seriesSlots,
  type ResourceWrites,
} from "./meeting-resources.js";
import {
  editMeetings,
  maySeeEvent,
  meetingTarget,
  type LinkedEvent,
  type MeetingActor,
  type MeetingGroup,
} from "./capabilities.js";

/** Long enough for a camp or a course that runs for some weeks. */
const maxMeetingDays = 31;

type MeetingFields = Pick<MeetingInput, "title" | "location" | "eventId"> & {
  startsAt: Date;
  endsAt: Date;
};
export type StoredMeeting = SeriesMeeting & {
  groupId: string;
  eventId: string | null;
  revision: number;
  /** Null for single meetings and after the series ended. */
  seriesId: string | null;
  /** Resources with a booking, also a declined one. */
  resourceIds: string[];
};
/** A series with the resources that each of its meetings books. */
type PlannedSeries = MeetingSeries & { resourceIds: string[] };
export type StoredSeries = PlannedSeries & { id: string; groupId: string };

export interface MeetingTransaction extends ResourceWrites {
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
  createSeries(groupId: string, series: PlannedSeries): Promise<StoredSeries>;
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
  /** Frees the slots, because meetings may take over each other's day. */
  releaseSlots(ids: string[]): Promise<void>;
  replaceInSeries(meeting: SeriesMeeting): Promise<void>;
}
type SeriesTransaction = Pick<
  MeetingTransaction,
  | "seriesMeetings"
  | "addToSeries"
  | "releaseSlots"
  | "replaceInSeries"
  | "bookResources"
>;
interface MeetingWrites extends Clock {
  inTransaction<T>(work: (tx: MeetingTransaction) => Promise<T>): Promise<T>;
}
function assertTakesMeetings(group: MeetingGroup) {
  if (!isRunningParishGroup(group))
    throw UseCaseError.invalid(
      "Treffen planst du nur für laufende Gruppen, nicht für Benutzergruppen.",
    );
}

async function assertEvent(
  actor: MeetingActor,
  tx: MeetingTransaction,
  eventId: string | null,
) {
  if (!eventId) return;
  const event = requireFound(await tx.loadEvent(eventId));
  if (!maySeeEvent(actor, event)) throw UseCaseError.notFound();
}

export function meetingPeriod(
  input: Pick<MeetingInput, "startsAt" | "endsAt">,
) {
  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  assertPeriod(startsAt, endsAt, { maxDays: maxMeetingDays });
  return { startsAt, endsAt };
}
function meetingFields(input: MeetingInput): MeetingFields {
  const { title, location, eventId } = input;
  return { title, location, eventId, ...meetingPeriod(input) };
}

function assertUpcoming(series: MeetingSeries, now: Date) {
  if (!upcomingMeetings(series, now).length)
    throw UseCaseError.invalid(
      "Nach dieser Wiederholung findet im nächsten Jahr kein Treffen statt.",
    );
}

/**
 * Brings the stored meetings and their bookings in line with the rule and the
 * resources of their series.
 */
async function applySeries(
  tx: SeriesTransaction,
  series: StoredSeries,
  now: Date,
  move?: SeriesMove,
) {
  const { changed, added } = planSeries(
    series,
    await tx.seriesMeetings(series.id),
    now,
    move,
  );
  await tx.releaseSlots(changed.map(({ id }) => id));
  for (const meeting of changed) await tx.replaceInSeries(meeting);
  const ids: string[] = [];
  for (const meeting of added)
    ids.push((await tx.addToSeries(series, meeting)).id);
  await tx.bookResources(
    seriesSlots(await tx.seriesMeetings(series.id), series.resourceIds, now),
  );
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
    requirePermission(actor, editMeetings, meetingTarget(group));
    assertTakesMeetings(group);
    const { rule, title, location } = input;
    const resourceIds = await chosenResources(actor, tx, input.resourceIds, []);
    if (!rule) {
      const fields = meetingFields(input);
      await assertEvent(actor, tx, input.eventId);
      const { id } = await tx.create(groupId, fields);
      const { startsAt, endsAt } = fields;
      await tx.bookResources([
        { meetingId: id, startsAt, endsAt, resourceIds },
      ]);
      return { id };
    }
    if (input.eventId)
      throw UseCaseError.invalid(
        "Ein Event verknüpfst du nur mit einem einzelnen Treffen.",
      );
    const now = port.now();
    assertUpcoming({ title, location, rule }, now);
    const series = await tx.createSeries(groupId, {
      title,
      location,
      rule,
      resourceIds,
    });
    const [first] = await applySeries(tx, series, now);
    return { id: requireFound(first) };
  });
}

/** Loads a meeting that the actor may change, with its group. */
export async function loadEditable(
  actor: MeetingActor,
  tx: Pick<MeetingTransaction, "loadMeeting" | "loadGroup">,
  meetingId: string,
) {
  const meeting = requireFound(await tx.loadMeeting(meetingId));
  const group = requireFound(await tx.loadGroup(meeting.groupId));
  requirePermission(actor, editMeetings, meetingTarget(group));
  return { meeting, group };
}

/** The active series that an upcoming meeting still stands for. */
export async function loadSeriesOf(
  tx: Pick<MeetingTransaction, "loadSeries">,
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

/** The series after a change of one of its meetings, and the way there. */
export function movedSeries(
  series: StoredSeries,
  meeting: StoredMeeting,
  input: Pick<MeetingInput, "startsAt" | "endsAt" | "rule">,
  now: Date,
) {
  if (meeting.detached || !meeting.date)
    throw UseCaseError.conflict(
      "Dieses Treffen wurde einzeln geändert. Ändere die Serie über ein anderes Treffen.",
    );
  const { startsAt, endsAt } = meetingPeriod(input);
  const rule = changedRule(series.rule, {
    date: meeting.date,
    next: { startsAt, endsAt },
    scope: "all",
    explicit: input.rule,
  });
  // An explicit rule names its own days, so removed weeks keep their slots.
  const moveSlot = input.rule
    ? (day: string) => day
    : slotMover(series.rule, meeting.date, parishDay(startsAt));
  const next = { ...series, rule };
  assertUpcoming(next, now);
  return { next, move: { localTime: series.rule.localTime, moveSlot } };
}

async function updateSeries(
  actor: MeetingActor,
  tx: MeetingTransaction,
  meeting: StoredMeeting,
  { input, now }: { input: MeetingInput; now: Date },
) {
  const series = await loadSeriesOf(tx, meeting, now);
  const { next, move } = movedSeries(series, meeting, input, now);
  const changed = {
    ...next,
    title: input.title,
    location: input.location,
    resourceIds: await chosenResources(
      actor,
      tx,
      input.resourceIds,
      series.resourceIds,
    ),
  };
  await tx.changeSeries(changed);
  await applySeries(tx, changed, now, move);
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
      return updateSeries(actor, tx, meeting, { input, now: port.now() });
    const fields = meetingFields(input);
    // A link that somebody else set stays, even to an event hidden here.
    if (input.eventId !== meeting.eventId)
      await assertEvent(actor, tx, input.eventId);
    const resourceIds = await chosenResources(
      actor,
      tx,
      input.resourceIds,
      meeting.resourceIds,
    );
    await tx.change(meetingId, {
      ...fields,
      detached: meeting.seriesId !== null,
    });
    const { startsAt, endsAt } = fields;
    await tx.bookResources([{ meetingId, startsAt, endsAt, resourceIds }]);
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
    if (scope === "single") {
      await tx.archive(meetingId, meeting.seriesId !== null);
      return tx.releaseResources([meetingId]);
    }
    const now = port.now();
    const series = await loadSeriesOf(tx, meeting, now);
    await tx.endSeries(series.id);
    const upcoming = (await tx.seriesMeetings(series.id)).filter(
      ({ startsAt, archived }) => startsAt > now && !archived,
    );
    for (const { id, detached } of upcoming) await tx.archive(id, detached);
    await tx.releaseResources(upcoming.map(({ id }) => id));
  });
  return { ok: true as const };
}

/** Daily: adds the meetings that came within reach of an active series. */
export async function extendMeetingSeries(
  seriesId: string,
  tx: SeriesTransaction & Pick<MeetingTransaction, "loadGroup" | "loadSeries">,
  now: Date,
) {
  const series = await tx.loadSeries(seriesId);
  const group = series && (await tx.loadGroup(series.groupId));
  if (!group || !isRunningParishGroup(group)) return [];
  return applySeries(tx, series, now);
}
