import { z } from "zod";
import { recurrenceInput } from "./events.js";
import { bookingState } from "./resources.js";
import { id, instant, name, revision, shortText } from "./scalars.js";

const maxMeetingResources = 20;
const meetingDetails = z.object({
  title: name,
  /** Free text, because small groups also meet in private homes. */
  location: shortText,
  startsAt: instant,
  endsAt: instant,
  /** Event that the meeting belongs to, such as a service. */
  eventId: id.nullable(),
});
/** With a rule, the date and time of all meetings come from the rule. */
export const meetingInput = meetingDetails.extend({
  rule: recurrenceInput.optional(),
  /** Resources to book for each meeting; keeps the present ones if missing. */
  resourceIds: id.array().max(maxMeetingResources).optional(),
});
/** `all` means every upcoming meeting of the series. */
export const meetingScope = z.enum(["single", "all"]);
export const meetingUpdateInput = meetingInput.extend({
  scope: meetingScope,
  revision,
});
export const meetingArchiveInput = z.object({ scope: meetingScope });

export const meeting = meetingDetails.omit({ eventId: true }).extend({
  id,
  revision,
  /** The title is null when the reader may not see the event. */
  event: z.object({ id, title: name.nullable() }).nullable(),
  /** Rule of the active series that the meeting belongs to. */
  rule: recurrenceInput.nullable(),
  /** Whether the meeting was changed on its own and left its series. */
  detached: z.boolean(),
  /** Resources with the state of their booking. */
  resources: z.object({ id, name, status: bookingState }).array(),
});
/** Planned times and resources, to look for conflicts before saving. */
export const meetingCheckInput = z.object({
  /** The meeting to change; a new one without it. */
  meetingId: id.optional(),
  scope: meetingScope.default("single"),
  startsAt: instant,
  endsAt: instant,
  rule: recurrenceInput.optional(),
  resourceIds: id.array().min(1).max(maxMeetingResources),
});
/** Times at which a resource already has another confirmed booking. */
export const meetingConflicts = z
  .object({ resourceId: id, startsAt: instant, endsAt: instant })
  .array();
export const meetingsFilter = z.object({
  period: z.enum(["upcoming", "past"]).default("upcoming"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export const meetingCalendarFilter = z.object({ from: instant, to: instant });
/** What a reader of meetings learns about their group. */
export const meetingGroup = z.object({ id, name });
export const calendarMeeting = meeting.extend({
  group: meetingGroup,
  /** Campus of the group; null for groups of the whole parish. */
  campusId: id.nullable(),
  /** Whether the reader belongs to the group today. */
  isMember: z.boolean(),
  canEdit: z.boolean(),
});
export const meetingPage = z.object({
  /** False for people who neither belong to the group nor hold a right. */
  canRead: z.boolean(),
  canEdit: z.boolean(),
  meetings: meeting.array(),
  hasMore: z.boolean(),
});

/**
 * Plans one meeting of a group or, with a rule, a series up to one year ahead.
 * Needs `meeting.edit` for the group and `resource.book` for each resource.
 * Free resources that need no approval are booked at once, others requested.
 * Fails with `invalid` for ended groups,
 * for user groups and for rules without a meeting in the next year, and with
 * `not_found` for events the actor may not see. One transaction.
 */
export const meetingsCreateCommand = z.object({
  name: z.literal("meetings.create.v1"),
  groupId: id,
  input: meetingInput,
});
/**
 * Changes one meeting or all upcoming meetings of its series. Meetings that
 * were changed or removed on their own keep that state. Bookings move along.
 * Needs `meeting.edit` for the group and `resource.book` for each added
 * resource. Fails with `conflict` for an outdated revision or when the
 * meeting no longer stands for its series. One transaction.
 */
export const meetingsUpdateCommand = z.object({
  name: z.literal("meetings.update.v1"),
  meetingId: id,
  input: meetingUpdateInput,
});
/**
 * Removes one meeting, or ends its series and removes all upcoming meetings.
 * Cancels their bookings.
 * Needs `meeting.edit` for the group. One transaction.
 */
export const meetingsArchiveCommand = z.object({
  name: z.literal("meetings.archive.v1"),
  meetingId: id,
  scope: meetingScope,
});
/** Active members of the group may read its meetings without a right. */
export const meetingsListQuery = z.object({
  name: z.literal("meetings.list.v1"),
  groupId: id,
  filter: meetingsFilter,
});
/**
 * Meetings of a period from all groups that the reader belongs to or holds a
 * right for. Archived groups are left out.
 */
export const meetingsListCalendarQuery = z.object({
  name: z.literal("meetings.list-calendar.v1"),
  filter: meetingCalendarFilter,
});
/** Running groups that the reader may plan meetings for, by name. */
export const meetingsListGroupsQuery = z.object({
  name: z.literal("meetings.list-groups.v1"),
});
/**
 * Looks for conflicting bookings without changing anything. Needs the same
 * rights as saving the meeting.
 */
export const meetingsCheckResourcesQuery = z.object({
  name: z.literal("meetings.check-resources.v1"),
  input: meetingCheckInput,
});

export type Meeting = z.infer<typeof meeting>;
export type CalendarMeeting = z.infer<typeof calendarMeeting>;
export type MeetingsListCalendarQuery = z.infer<
  typeof meetingsListCalendarQuery
>;
export type PlannableGroup = z.infer<typeof meetingGroup>;
export type MeetingPage = z.infer<typeof meetingPage>;
export type MeetingInput = z.infer<typeof meetingInput>;
export type MeetingUpdateInput = z.infer<typeof meetingUpdateInput>;
export type MeetingsCreateCommand = z.infer<typeof meetingsCreateCommand>;
export type MeetingsUpdateCommand = z.infer<typeof meetingsUpdateCommand>;
export type MeetingsArchiveCommand = z.infer<typeof meetingsArchiveCommand>;
export type MeetingsCheckResourcesQuery = z.infer<
  typeof meetingsCheckResourcesQuery
>;
export type MeetingsListQuery = z.infer<typeof meetingsListQuery>;
