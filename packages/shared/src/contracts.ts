import { named } from "@gemeinde/contracts/administration";
export {
  permission,
  level,
  permissionEntry,
  scope,
  scopeInput,
  target,
  effective,
  bundleInput,
  bundle,
  grantInput,
  grant,
  explanationInput,
  explanation,
} from "@gemeinde/contracts/access";
export { person, personLabel } from "@gemeinde/contracts/people";
import { memberState } from "@gemeinde/contracts/groups";
import {
  person,
  personField,
  personLabel,
  relationKind,
} from "@gemeinde/contracts/people";
export {
  invitation,
  personInput,
  personPatch,
  relationKind,
  relationshipInput,
} from "@gemeinde/contracts/people";
import { z } from "zod";
import { arrangementView, songSummary } from "@gemeinde/contracts/songs";
import {
  preferenceName,
  serviceInput,
  swapStatus,
} from "@gemeinde/contracts/service-planning";
export {
  answer,
  demandInput,
  linkAnswer,
  linkInput,
  requestInput,
  serviceInput,
} from "@gemeinde/contracts/service-planning";
import { agendaInput, agendaTemplate } from "@gemeinde/contracts/agenda";
import {
  eventGroupColor,
  eventGroupInput,
  recurrenceInput,
  scheduleInput,
  venueInput,
} from "@gemeinde/contracts/events";
import { id, instant, name, date } from "@gemeinde/contracts/scalars";

export {
  agendaInput,
  agendaItem,
  agendaItems,
  agendaSong,
  agendaTask,
} from "@gemeinde/contracts/agenda";
export {
  eventGroupColor,
  eventGroupInput,
  eventInput,
  eventQuery,
  recurrenceInput,
  seriesScope,
  eventTemplateInput,
  eventTemplateView,
  eventTemplateOptions,
  eventChangePreview,
  scheduleInput,
  venueInput,
} from "@gemeinde/contracts/events";
export {
  resourceInput,
  resourceView,
  resourceKind,
  bookingView,
  bookingPeriod,
  resourceOptions,
} from "@gemeinde/contracts/resources";
export {
  calendarFeedView,
  calendarFeedIssued,
} from "@gemeinde/contracts/accounts";
export {
  absenceInput,
  absenceView,
  preferenceView,
  swapView,
} from "@gemeinde/contracts/service-planning";
export { arrangementInput, arrangementView } from "@gemeinde/contracts/songs";
export {
  id,
  instant,
  longText,
  name,
  revision,
  date,
  email,
  shortText,
  token,
} from "@gemeinde/contracts/scalars";

export {
  actor,
  credentials,
  password,
  passwordMinimum,
  passwordPolicy,
  recoveryCodes,
  resetRequest,
  tokenPassword,
  totpCode,
  totpDisable,
  totpSetup,
  totpSetupInput,
} from "@gemeinde/contracts/accounts";
export const ok = z.object({ ok: z.literal(true) });
export const archived = z.object({ archived: z.boolean() });
export const archiveDate = instant.nullable();
export const boolQuery = z.enum(["true", "false"]).optional();
export const assignmentCandidate = personLabel.extend({
  hasOverlap: z.boolean(),
  absent: z.boolean(),
  preference: preferenceName.nullable(),
  monthlyLimit: z.number().nullable(),
  acceptedLastEightWeeks: z.number(),
  aboveMonthlyLimit: z.boolean(),
});
export const positionState = z.enum([
  "OPEN",
  "REQUESTED",
  "ACCEPTED",
  "DECLINED",
  "SWAP_PENDING",
  "RECONFIRM_PENDING",
  "CANCELED",
]);

export const idParam = z.object({ id });
export const health = z.object({ status: z.literal("ok") });

export const relationship = z.object({
  id,
  person: personLabel,
  kind: relationKind,
});
export const personDetail = person.extend({
  relationships: z.array(relationship),
  editableFields: z.array(personField),
  canInvite: z.boolean(),
  canArchive: z.boolean(),
});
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
export {
  eventFieldKind,
  eventField,
  eventTypeInput,
  eventType,
  eventTypeUpdate,
  customValue,
  customValues,
  eventData,
  eventTypeAssignment,
  eventValuesInput,
  eventDataUpdate,
  eventEntryInput,
  eventEntryUpdate,
  eventEntryArchive,
  eventEntryParam,
  eventEntry,
  eventEntryQuery,
  eventEntryPage,
  eventDataOverview,
} from "@gemeinde/contracts/event-data";
export const service = serviceInput.extend({
  id,
  archivedAt: archiveDate,
  category: named,
});
export const attempt = z.object({
  id,
  person: personLabel,
  state: positionState,
  requestedAt: instant,
  answeredAt: archiveDate,
  remindedAt: archiveDate,
});
export const position = z.object({
  id,
  number: z.number(),
  state: positionState,
  service,
  attempts: z.array(attempt),
  swaps: z
    .object({
      id,
      status: swapStatus,
      createdAt: instant,
      decidedAt: archiveDate,
    })
    .array(),
});
export const eventDetail = eventItem.extend({ positions: z.array(position) });
export const eventSummary = z.object({
  appointment: schedule,
  eventGroup: eventGroup.pick({ id: true, name: true }),
  title: z.string(),
});
export const personalService = z.object({
  id,
  positionId: id,
  state: positionState,
  canRespond: z.boolean(),
  canSwap: z.boolean(),
  event: eventSummary,
  serviceName: z.string(),
  number: z.number(),
});

export const personActivity = z.object({
  memberships: z.array(
    z.object({
      id,
      state: memberState,
      groupName: name,
      roleName: name,
      validFrom: date,
      validTo: date.nullable(),
    }),
  ),
  assignments: z.array(
    z.object({
      id,
      state: positionState,
      eventId: id.nullable(),
      title: name,
      startsAt: instant,
      serviceName: name,
      number: z.number(),
    }),
  ),
});

export const standalone = schedule.extend({ canEdit: z.boolean() });

export {
  songFileLimit,
  songUpload,
  songQuery,
  songSummary,
  songDetail,
  songDetailsInput,
  songList,
  songListItem,
  songTag,
} from "@gemeinde/contracts/songs";

export const agendaResult = agendaInput.extend({
  template: agendaTemplate,
  blocks: agendaTemplate,
  event: z.object({
    title: name,
    startsAt: instant,
    endsAt: instant,
    venue: z.string(),
    group: name,
  }),
  canEdit: z.boolean(),
  canAssign: z.boolean(),
  canChooseSongs: z.boolean(),
  people: personLabel.array(),
  teams: z.object({ id, name, selectable: z.boolean() }).array(),
  services: z.object({ id, name, teamId: id, selectable: z.boolean() }).array(),
  songs: songSummary.pick({ id: true, title: true }).array(),
  arrangements: arrangementView.array(),
});

export const personalAgendaTask = z.object({
  eventId: id,
  eventTitle: name,
  point: name,
  title: name,
  startsAt: instant,
  venue: z.string(),
  canOpen: z.boolean(),
});

export {
  personField,
  importPreviewInput,
  mapping,
  importInput,
  importCommit,
  importPreview,
  imported,
} from "@gemeinde/contracts/people";

export {
  mergeInput,
  peopleQuery,
  savedView,
  viewInput,
} from "@gemeinde/contracts/people";

export {
  groupState,
  memberState,
  groupPurpose,
  role,
  groupTypeInput,
  groupType,
  groupInput,
  group,
  memberInput,
  member,
  atQuery,
} from "@gemeinde/contracts/groups";

export {
  namedInput,
  named,
  settings,
  settingsResult,
  audit,
  directory,
} from "@gemeinde/contracts/administration";

export {
  mailTemplateInput,
  mailTemplate,
  messageInput,
  recipient,
  recipientsQuery,
} from "@gemeinde/contracts/messaging";

export {
  documentSlug,
  documentSeriesInput,
  documentSeries,
  documentDetailsInput,
  documentInput,
  documentItem,
  documentQuery,
  documentFile,
  documentFileParam,
  latestDocumentFileParam,
  documentPublication,
  documentPdfLimit,
  documentCoverLimit,
} from "@gemeinde/contracts/documents";
