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
  editMeetings,
  maySeeEvent,
  meetingTarget,
  takesMeetings,
  type LinkedEvent,
  type MeetingActor,
  type MeetingGroup,
} from "./capabilities.js";

/** Long enough for a camp or a course that runs for some weeks. */
const maxMeetingDays = 31;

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
  /** Frees the slots, because meetings may take over each other's day. */
  releaseSlots(ids: string[]): Promise<void>;
  replaceInSeries(meeting: SeriesMeeting): Promise<void>;
}
type SeriesTransaction = Pick<
  MeetingTransaction,
  "seriesMeetings" | "addToSeries" | "releaseSlots" | "replaceInSeries"
>;
interface MeetingWrites extends Clock {
  inTransaction<T>(work: (tx: MeetingTransaction) => Promise<T>): Promise<T>;
}
function assertTakesMeetings(group: MeetingGroup) {
  if (!takesMeetings(group))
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
  requirePermission(actor, editMeetings, meetingTarget(group));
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
  const moveSlot = input.rule
    ? (day: string) => day
    : slotMover(series.rule, meeting.date, parishDay(startsAt));
  const next = { ...series, title, location, rule };
  assertUpcoming(next, now);
  await tx.changeSeries(next);
  await applySeries(tx, next, now, {
    localTime: series.rule.localTime,
    moveSlot,
  });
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
