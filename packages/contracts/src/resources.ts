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
export const bookingInput = bookingPeriod.extend({
  resourceId: id,
  eventId: id.optional(),
});
export const bookingView = bookingPeriod.extend({
  id,
  resourceId: id,
  eventId: id.nullable(),
  status: bookingState,
  reason: z.string().nullable(),
  resourceName: name.optional(),
});
export const bookingDecisionInput = z.object({
  status: z.enum(["CONFIRMED", "REJECTED"]),
  reason: shortText.optional(),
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
export const bookingListFilter = bookingPeriod.extend({
  campusId: id.optional(),
  kind: resourceKind.optional(),
  resourceId: id.optional(),
  eventId: id.optional(),
  approvals: z.enum(["true", "false"]).optional(),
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
  book: z.object({ name: z.literal("resources.book.v1"), input: bookingInput }),
  decide: z.object({
    name: z.literal("resources.decide.v1"),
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
  check: z.object({
    name: z.literal("resources.check-availability.v1"),
    input: bookingInput,
  }),
};
export type ResourceInput = z.infer<typeof resourceInput>;
export type BookingInput = z.infer<typeof bookingInput>;
export type BookingDecision = z.infer<typeof bookingDecisionInput>;
export type BookingListFilter = z.infer<typeof bookingListFilter>;
export type ResourcesFilter = z.infer<typeof resourcesFilter>;
export type ResourceView = z.infer<typeof resourceView>;
export type BookingView = z.infer<typeof bookingView>;
export type ResourceOptions = z.infer<typeof resourceOptions>;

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
