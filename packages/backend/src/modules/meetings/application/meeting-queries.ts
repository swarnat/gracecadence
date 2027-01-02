import {
  meetingsListCalendarQuery,
  meetingsListQuery,
  type CalendarMeeting,
  type Meeting,
  type MeetingPage,
  type MeetingsListCalendarQuery,
  type MeetingsListQuery,
  type PlannableGroup,
} from "@gemeinde/contracts/meetings";
import {
  calendarPeriod,
  pageWindow,
  parseInput,
  requireFound,
  slicePage,
} from "@gemeinde/foundation";
import {
  maySeeEvent,
  mayPlanMeetings,
  meetingCapabilities,
  type LinkedEvent,
  type MeetingActor,
  type MeetingGroup,
} from "./capabilities.js";

const meetingPageSize = 20;

type ReaderGroup = MeetingGroup & {
  /** Whether the actor belongs to the group today. */
  isMember: boolean;
};
export type ListedMeeting = Omit<Meeting, "event" | "startsAt" | "endsAt"> & {
  startsAt: Date;
  endsAt: Date;
  event: LinkedEvent | null;
};
export interface MeetingReads {
  loadGroup(id: string): Promise<ReaderGroup | null>;
  listMeetings(
    groupId: string,
    selection: { past: boolean; offset: number; limit: number },
  ): Promise<ListedMeeting[]>;
  /** Meetings that touch the period, by start. */
  listCalendar(
    period: ReturnType<typeof calendarPeriod>,
  ): Promise<(ListedMeeting & { group: ReaderGroup & { name: string } })[]>;
  /** Groups in reach of the right to plan meetings, by name. */
  listGroups(): Promise<(MeetingGroup & { name: string })[]>;
}

/** Hides the title of an event that the reader may not see. */
function meetingView(
  actor: MeetingActor,
  { startsAt, endsAt, event, ...meeting }: ListedMeeting,
): Meeting {
  return {
    ...meeting,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    event: event && {
      id: event.id,
      title: maySeeEvent(actor, event) ? event.title : null,
    },
  };
}

export async function listMeetings(
  actor: MeetingActor,
  query: MeetingsListQuery,
  port: Pick<MeetingReads, "loadGroup" | "listMeetings">,
): Promise<MeetingPage> {
  const { groupId, filter } = parseInput(meetingsListQuery, query);
  const group = requireFound(await port.loadGroup(groupId));
  const { canRead, canEdit } = meetingCapabilities(actor, group);
  if (!canRead) return { canRead, canEdit, meetings: [], hasMore: false };
  const { items, hasMore } = slicePage(
    await port.listMeetings(groupId, {
      past: filter.period === "past",
      ...pageWindow((filter.page - 1) * meetingPageSize, meetingPageSize),
    }),
    meetingPageSize,
  );
  return {
    canRead,
    canEdit,
    meetings: items.map((item) => meetingView(actor, item)),
    hasMore,
  };
}

export async function listCalendarMeetings(
  actor: MeetingActor,
  query: MeetingsListCalendarQuery,
  port: Pick<MeetingReads, "listCalendar">,
): Promise<CalendarMeeting[]> {
  const { filter } = parseInput(meetingsListCalendarQuery, query);
  const meetings = await port.listCalendar(calendarPeriod(filter));
  return meetings.flatMap(({ group, ...meeting }) => {
    const { canRead, canEdit } = meetingCapabilities(actor, group);
    if (!canRead) return [];
    return {
      ...meetingView(actor, meeting),
      group: { id: group.id, name: group.name },
      campusId: group.campusId,
      isMember: group.isMember,
      canEdit,
    };
  });
}

export async function listPlannableGroups(
  actor: MeetingActor,
  port: Pick<MeetingReads, "listGroups">,
): Promise<PlannableGroup[]> {
  const groups = await port.listGroups();
  return groups
    .filter((group) => mayPlanMeetings(actor, group))
    .map(({ id, name }) => ({ id, name }));
}
