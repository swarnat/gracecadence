import { z } from "zod";
import { id, instant, name, shortText } from "./scalars.js";

export const resourceKind = z.enum(["ROOM", "VEHICLE", "EQUIPMENT"]);
export const bookingState = z.enum([
  "REQUESTED",
  "CONFIRMED",
  "REJECTED",
  "CANCELED",
]);
export const resourceInput = z.object({
  name,
  campusId: id,
  kind: resourceKind,
  mode: z.enum(["DIRECT", "APPROVAL"]),
  approvalGroupId: id.nullable(),
  venueId: id.nullable(),
});
export const resourceView = resourceInput.extend({
  id,
  archivedAt: instant.nullable(),
  canManage: z.boolean(),
  canBook: z.boolean(),
  canApprove: z.boolean(),
});
export const bookingPeriod = z.object({ startsAt: instant, endsAt: instant });
export const availabilityInput = bookingPeriod.extend({
  resourceId: id,
  eventId: id.optional(),
});
/** What a booking by hand is for, and for whom. */
export const bookingNote = z.object({
  purpose: shortText.min(1),
  contactId: id.nullable(),
});
export const bookingInput = availabilityInput.extend({
  /** Needed exactly when the booking names no event. */
  purpose: bookingNote.shape.purpose.optional(),
  /** Only together with a purpose. */
  contactId: bookingNote.shape.contactId.optional(),
});
export const bookingView = bookingPeriod.extend({
  id,
  resourceId: id,
  eventId: id.nullable(),
  status: bookingState,
  reason: z.string().nullable(),
  resourceName: name.optional(),
  /**
   * What the booking is for. Approvers, resource managers and the requester
   * always see it; others only for events and meetings that they may see.
   */
  occasion: z
    .object({ title: z.string(), groupName: z.string().nullable() })
    .nullable(),
  /** Who asked for it; for approvers, managers and the requester only. */
  requestedBy: z.string().nullable(),
  /** Whom a booking by hand is for; shown to the same people. */
  bookedFor: z.string().nullable(),
  /** The note about a booking by hand, if the reader may change it. */
  note: bookingNote.extend({ purpose: z.string() }).nullable().optional(),
  /** Upcoming open requests of the same series; for approvers only. */
  series: z
    .object({ id, requests: z.number().int(), until: instant })
    .nullable()
    .optional(),
});
export const bookingDecisionInput = z.object({
  status: z.enum(["CONFIRMED", "REJECTED"]),
  reason: shortText.optional(),
});
/** How a decision about all open requests of a series went. */
export const seriesDecision = z.object({
  decided: z.number().int(),
  /** Requests that stay open, because the resource is taken at their time. */
  occupied: bookingPeriod.array(),
});
export const resourcesFilter = z.object({
  campusId: id.optional(),
  kind: resourceKind.optional(),
  purpose: z.enum(["read", "manage", "book"]).optional(),
});
const resourceOption = z.object({ id, name });
export const resourceOptions = z.object({
  campuses: resourceOption.array(),
  venues: resourceOption.extend({ campusId: id }).array(),
  groups: resourceOption.extend({ campusId: id.nullable() }).array(),
});
/** Narrows the open requests down to a campus or a kind of resource. */
export const openRequestsFilter = resourcesFilter.omit({ purpose: true });
export const bookingListFilter = bookingPeriod.extend({
  campusId: id.optional(),
  kind: resourceKind.optional(),
  resourceId: id.optional(),
  eventId: id.optional(),
});
export const availability = z.object({ conflicts: bookingPeriod.array() });
export const resourceCommands = {
  create: z.object({
    name: z.literal("resources.create.v1"),
    input: resourceInput,
  }),
  update: z.object({
    name: z.literal("resources.update.v1"),
    resourceId: id,
    input: resourceInput,
  }),
  archive: z.object({
    name: z.literal("resources.archive.v1"),
    resourceId: id,
  }),
  /**
   * Books a free resource or requests it. Needs `resource.book`, for an event
   * also the right to edit it. Fails with `invalid` unless the input has
   * either an event or a purpose, and with `not_found` for a contact that
   * the actor may not see. One transaction.
   */
  book: z.object({ name: z.literal("resources.book.v1"), input: bookingInput }),
  /**
   * Changes purpose and contact of an active booking by hand. Needs
   * `resource.manage`, or `resource.book` for an own booking. Fails with
   * `conflict` for other bookings and with `not_found` for a new contact
   * that the actor may not see. One transaction.
   */
  annotate: z.object({
    name: z.literal("resources.annotate.v1"),
    bookingId: id,
    input: bookingNote,
  }),
  decide: z.object({
    name: z.literal("resources.decide.v1"),
    bookingId: id,
    input: bookingDecisionInput,
  }),
  /**
   * Decides all upcoming open requests of the series that the booking belongs
   * to, for the same resource. Needs `resource.approve`. Requests at occupied
   * times stay open when confirming. Fails with `conflict` without an open
   * request. One transaction; each requester gets one mail.
   */
  decideSeries: z.object({
    name: z.literal("resources.decide-series.v1"),
    bookingId: id,
    input: bookingDecisionInput,
  }),
};
export const resourceQueries = {
  options: z.object({ name: z.literal("resources.options.v1") }),
  list: z.object({
    name: z.literal("resources.list.v1"),
    filter: resourcesFilter,
  }),
  bookings: z.object({
    name: z.literal("resources.bookings.v1"),
    filter: bookingListFilter,
  }),
  /**
   * All open requests that have not ended yet, by start, for the resources
   * that the actor may decide about. Needs `resource.approve` for them; there
   * is no error without it, only an empty list.
   */
  openRequests: z.object({
    name: z.literal("resources.list-open-requests.v1"),
    filter: openRequestsFilter,
  }),
  check: z.object({
    name: z.literal("resources.check-availability.v1"),
    input: availabilityInput,
  }),
};
export type ResourceInput = z.infer<typeof resourceInput>;
export type AvailabilityInput = z.infer<typeof availabilityInput>;
export type BookingInput = z.infer<typeof bookingInput>;
export type BookingNote = z.infer<typeof bookingNote>;
export type AnnotateBookingCommand = z.infer<typeof resourceCommands.annotate>;
export type BookingDecision = z.infer<typeof bookingDecisionInput>;
export type BookingListFilter = z.infer<typeof bookingListFilter>;
export type OpenRequestsQuery = z.infer<typeof resourceQueries.openRequests>;
export type OpenRequestsFilter = z.infer<typeof openRequestsFilter>;
export type ResourcesFilter = z.infer<typeof resourcesFilter>;
export type ResourceView = z.infer<typeof resourceView>;
export type DecideSeriesCommand = z.infer<typeof resourceCommands.decideSeries>;
export type SeriesDecision = z.infer<typeof seriesDecision>;
export type BookingView = z.infer<typeof bookingView>;
export type ResourceOptions = z.infer<typeof resourceOptions>;

/**
 * Open requests that one decision settles together: those of a series for the
 * same resource, or a single one. Keeps the order.
 */
export function groupOpenRequests(requests: readonly BookingView[]) {
  const groups = new Map<string, BookingView[]>();
  for (const request of requests) {
    const key = request.series
      ? request.resourceId + ":" + request.series.id
      : request.id;
    const group = groups.get(key);
    if (group) group.push(request);
    else groups.set(key, [request]);
  }
  return [...groups.values()];
}

export type ResourceSchedule = {
  startsAt: Date;
  endsAt: Date;
  venueId: string;
};
export interface EventResourceBookings {
  standalone(
    appointmentId: string,
    schedule: ResourceSchedule | null,
    requestedById: string,
  ): Promise<void>;
  create(
    eventId: string,
    schedule: ResourceSchedule,
    requestedById: string | null,
    templateResourceIds?: string[],
  ): Promise<void>;
  cancel(eventId: string): Promise<void>;
  preview(
    eventId: string,
    schedule: ResourceSchedule,
  ): Promise<
    { resourceId: string; name: string; status: string; conflict: boolean }[]
  >;
  move(
    eventId: string,
    schedule: ResourceSchedule,
    requestedById: string | null,
  ): Promise<void>;
  participants(eventId: string): Promise<{ personId: string; email: string }[]>;
}

/** The time of a meeting and the resources it needs. */
export type MeetingSlot = {
  meetingId: string;
  startsAt: Date;
  endsAt: Date;
  /** Keeps the booked resources when missing. */
  resourceIds?: string[];
};
export type ResourceConflict = { resourceId: string } & Pick<
  MeetingSlot,
  "startsAt" | "endsAt"
>;
/**
 * Books resources for group meetings within the transaction of the caller,
 * who has checked the rights.
 */
export interface MeetingResourceBookings {
  /** False while the parish does not use resources. */
  readonly enabled: boolean;
  /** The given resources without archived ones. */
  readonly load: (
    ids: string[],
  ) => Promise<
    { id: string; campusId: string; approvalGroupId: string | null }[]
  >;
  /**
   * Brings the bookings in line with the meetings. Without a requester, new
   * bookings of a series belong to whoever requested the earlier ones.
   */
  readonly sync: (
    slots: MeetingSlot[],
    requestedById: string | null,
  ) => Promise<void>;
  readonly cancel: (meetingIds: string[]) => Promise<void>;
  /** Cancels the bookings of all upcoming meetings of an archived group. */
  readonly cancelGroup: (groupId: string, now: Date) => Promise<void>;
  /** Periods in which something else has a confirmed booking. */
  readonly conflicts: (
    resourceIds: string[],
    periods: Pick<MeetingSlot, "startsAt" | "endsAt">[],
    exceptMeetingIds: string[],
  ) => Promise<ResourceConflict[]>;
}
