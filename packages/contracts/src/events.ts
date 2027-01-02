import { z } from "zod";
import {
  archiveDate,
  date,
  id,
  instant,
  name,
  revision,
  shortText,
} from "./scalars.js";

export const scheduleInput = z.object({
  title: name,
  startsAt: instant,
  endsAt: instant,
  venueId: id,
});
export const eventInput = scheduleInput.extend({ eventGroupId: id });

export const createEventCommand = z.object({
  name: z.literal("events.create.v1"),
  input: eventInput,
});
export const updateEventScheduleCommand = z.object({
  name: z.literal("events.update-schedule.v1"),
  eventId: id,
  input: scheduleInput,
  expectedRevision: revision.optional(),
  reconfirm: z.boolean().optional(),
});
/** What visitors of the public pages see when a published event is removed. */
export const eventRemoval = z.enum(["CANCELED", "HIDDEN"]);
export type EventRemoval = z.infer<typeof eventRemoval>;
export const archiveEventInput = z.object({
  /** Without an answer the event shows up as canceled until its day is over. */
  publicly: eventRemoval.default("CANCELED"),
});
export const archiveEventCommand = z.object({
  name: z.literal("events.archive.v1"),
  eventId: id,
  input: archiveEventInput.optional(),
});

export type CreateEventCommand = z.infer<typeof createEventCommand>;
export type UpdateEventScheduleCommand = z.infer<
  typeof updateEventScheduleCommand
>;
export type ArchiveEventCommand = z.infer<typeof archiveEventCommand>;

export const createStandaloneAppointmentCommand = z.object({
  name: z.literal("appointments.create-standalone.v1"),
  input: scheduleInput,
});
export const updateStandaloneAppointmentCommand = z.object({
  name: z.literal("appointments.update-standalone.v1"),
  appointmentId: id,
  input: scheduleInput,
});
export const archiveStandaloneAppointmentCommand = z.object({
  name: z.literal("appointments.archive-standalone.v1"),
  appointmentId: id,
});

export type CreateStandaloneAppointmentCommand = z.infer<
  typeof createStandaloneAppointmentCommand
>;
export type UpdateStandaloneAppointmentCommand = z.infer<
  typeof updateStandaloneAppointmentCommand
>;
export type ArchiveStandaloneAppointmentCommand = z.infer<
  typeof archiveStandaloneAppointmentCommand
>;

export const eventGroupColorOptions = [
  "GREEN",
  "BLUE",
  "PURPLE",
  "ORANGE",
  "TEAL",
  "PINK",
  "RED",
  "OCHRE",
  "INDIGO",
] as const;
export type EventGroupColor = (typeof eventGroupColorOptions)[number];
export const eventGroupColor = z.enum(eventGroupColorOptions);
export const eventGroupInput = z.object({
  name,
  campusId: id,
  color: eventGroupColor.optional(),
  description: z.string().trim().max(4000).optional(),
  swapNeedsApproval: z.boolean().optional(),
});

export const venueInput = z.object({
  name,
  campusId: id,
  room: shortText.nullable().optional(),
  address: shortText.nullable().optional(),
});

export const eventQuery = z.object({
  from: instant,
  to: instant,
  eventGroupId: id.optional(),
});

export const eventGroupsCreateCommand = z.object({
  name: z.literal("event-groups.create.v1"),
  input: eventGroupInput,
});
export const eventGroupsUpdateCommand = z.object({
  name: z.literal("event-groups.update.v1"),
  eventGroupId: id,
  input: eventGroupInput,
});
export const eventGroupsArchiveCommand = z.object({
  name: z.literal("event-groups.archive.v1"),
  eventGroupId: id,
});
export const eventGroupsRestoreCommand = z.object({
  name: z.literal("event-groups.restore.v1"),
  eventGroupId: id,
});
export const eventGroupCommand = z.discriminatedUnion("name", [
  eventGroupsCreateCommand,
  eventGroupsUpdateCommand,
  eventGroupsArchiveCommand,
  eventGroupsRestoreCommand,
]);

export const venuesCreateCommand = z.object({
  name: z.literal("venues.create.v1"),
  input: venueInput,
});
export const venuesUpdateCommand = z.object({
  name: z.literal("venues.update.v1"),
  venueId: id,
  input: venueInput,
});
export const venueCommand = z.discriminatedUnion("name", [
  venuesCreateCommand,
  venuesUpdateCommand,
]);

export type EventGroupCommand = z.infer<typeof eventGroupCommand>;
export type VenueCommand = z.infer<typeof venueCommand>;
export type EventGroupInput = z.infer<typeof eventGroupInput>;
export type VenueInput = z.infer<typeof venueInput>;
export type EventQueryFilter = z.infer<typeof eventQuery>;

export const eventsListCalendarQuery = z.object({
  name: z.literal("events.list-calendar.v1"),
  filter: eventQuery,
});
export const eventsGetDetailsQuery = z.object({
  name: z.literal("events.get-details.v1"),
  eventId: id,
});
export const appointmentsListStandaloneQuery = z.object({
  name: z.literal("appointments.list-standalone.v1"),
  filter: eventQuery,
});
export const servicePlanListQuery = z.object({
  name: z.literal("service-plan.list.v1"),
  filter: eventQuery,
});
export const eventGroupsListVisibleQuery = z.object({
  name: z.literal("event-groups.list-visible.v1"),
});
export const venuesListSelectableQuery = z.object({
  name: z.literal("venues.list-selectable.v1"),
  eventGroupId: id.optional(),
});
export const eventQueries = z.discriminatedUnion("name", [
  eventsListCalendarQuery,
  eventsGetDetailsQuery,
  appointmentsListStandaloneQuery,
  servicePlanListQuery,
  eventGroupsListVisibleQuery,
  venuesListSelectableQuery,
]);

export type EventQuery = z.infer<typeof eventQueries>;

export const recurrenceInput = z.object({
  frequency: z.enum(["weekly", "monthly"]),
  interval: z.number().int().min(1).max(52),
  weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  ordinals: z
    .array(z.union([z.literal(-1), z.number().int().min(1).max(5)]))
    .min(1)
    .max(6)
    .optional(),
  startDate: date,
  localTime: z.iso.time({ precision: -1 }),
  durationMinutes: z.number().int().min(1).max(10080),
  until: date.optional(),
  count: z.number().int().min(1).max(1000).optional(),
});
export const seriesInput = z.object({
  eventGroupId: id,
  venueId: id,
  title: name,
  rule: recurrenceInput,
  templateId: id.optional(),
});
export const seriesScope = z.enum(["single", "following", "all"]);
export const seriesChangeInput = z.object({
  scope: seriesScope,
  schedule: scheduleInput,
  expectedRevision: revision,
  rule: recurrenceInput.optional(),
  reconfirm: z.boolean().optional(),
});
export const seriesResult = z.object({ id, eventIds: z.array(id) });
export const createSeriesCommand = z.object({
  name: z.literal("calendar.series.create.v1"),
  input: seriesInput,
});
export const updateSeriesCommand = seriesChangeInput.extend({
  name: z.literal("calendar.series.update.v1"),
  occurrenceId: id,
});
export type CreateSeriesCommand = z.infer<typeof createSeriesCommand>;
export type UpdateSeriesCommand = z.infer<typeof updateSeriesCommand>;

export const templateDemand = z.object({
  serviceId: id,
  count: z.number().int().min(1).max(50),
});
export const eventTemplateInput = z.object({
  name,
  eventTypeId: id,
  venueId: id,
  durationMinutes: z.number().int().min(1).max(10080),
  services: templateDemand.array().max(40),
  resourceIds: id.array().max(40),
});
export const eventTemplateView = eventTemplateInput.extend({
  id,
  eventGroupId: id,
  archivedAt: instant.nullable(),
});
const option = z.object({ id, name });
export const eventTemplateOptions = z.object({
  eventTypes: option.array(),
  services: option.array(),
  resources: option.array(),
  venues: option.array(),
});
export const templateCommands = {
  create: z.object({
    name: z.literal("event-templates.create.v1"),
    eventGroupId: id,
    input: eventTemplateInput,
  }),
  update: z.object({
    name: z.literal("event-templates.update.v1"),
    eventGroupId: id,
    templateId: id,
    input: eventTemplateInput,
  }),
  archive: z.object({
    name: z.literal("event-templates.archive.v1"),
    eventGroupId: id,
    templateId: id,
  }),
};
export const templateQueries = {
  list: z.object({
    name: z.literal("event-templates.list.v1"),
    eventGroupId: id,
  }),
  options: z.object({
    name: z.literal("event-templates.options.v1"),
    eventGroupId: id,
  }),
};
export type EventTemplateInput = z.infer<typeof eventTemplateInput>;
export type EventTemplateView = z.infer<typeof eventTemplateView>;
export type EventTemplateOptions = z.infer<typeof eventTemplateOptions>;
export interface EventTemplateEffects {
  initialize(eventId: string, template: EventTemplateInput): Promise<void>;
}

export const previewEventChangeInput = z.object({
  schedule: scheduleInput,
  scope: seriesScope.optional(),
  rule: recurrenceInput.optional(),
});
export const rescheduleEventInput = previewEventChangeInput
  .omit({ scope: true, rule: true })
  .extend({
    expectedRevision: revision,
    reconfirm: z.boolean().default(false),
  });
export const previewEventChangeQuery = previewEventChangeInput.extend({
  name: z.literal("events.preview-change.v1"),
  eventId: id,
});
export const rescheduleEventCommand = rescheduleEventInput.extend({
  name: z.literal("events.reschedule.v1"),
  eventId: id,
});
const affectedName = z
  .object({ id, firstName: z.string(), lastName: z.string() })
  .nullable();
const impact = {
  person: affectedName,
  absent: z.boolean(),
  overlap: z.boolean(),
};
export const eventChangePreview = z.object({
  revision,
  assignments: z
    .object({ ...impact, service: z.string(), state: z.string() })
    .array(),
  tasks: z.object({ ...impact, title: z.string() }).array(),
  bookings: z
    .object({
      resourceId: id,
      name: z.string(),
      status: z.string(),
      conflict: z.boolean(),
    })
    .array(),
});
export type EventChangePreview = z.infer<typeof eventChangePreview>;
export type RescheduleEventCommand = z.infer<typeof rescheduleEventCommand>;
export type PreviewEventChangeQuery = z.infer<typeof previewEventChangeQuery>;

/** Names of the domain events that the event outbox records. */
export const outboxEvents = {
  appointmentRescheduled: "appointment.rescheduled.v1",
} as const;

/** Event group as the calendar and the administration show it. */
export const eventGroup = eventGroupInput.extend({
  color: eventGroupColor,
  description: z.string(),
  swapNeedsApproval: z.boolean(),
  id,
  archivedAt: archiveDate,
  canEdit: z.boolean(),
  canCalendarEdit: z.boolean(),
  canAssign: z.boolean(),
});
export const venue = venueInput.extend({ id, archivedAt: archiveDate });
export const schedule = scheduleInput.extend({
  id,
  venue,
  scheduleVersion: z.number(),
  revision: z.number(),
  seriesId: id.nullable(),
  recurrenceRule: recurrenceInput.optional(),
  detached: z.boolean(),
});
export const eventItem = z.object({
  id,
  eventGroupId: id,
  appointment: schedule,
  eventGroup,
  canEdit: z.boolean(),
  canSeriesEdit: z.boolean(),
  canAssign: z.boolean(),
  canReadServices: z.boolean(),
  canReadData: z.boolean(),
  canOpen: z.boolean(),
});
export const eventSummary = z.object({
  appointment: schedule,
  eventGroup: eventGroup.pick({ id: true, name: true }),
  title: z.string(),
});
export const standalone = schedule.extend({ canEdit: z.boolean() });
