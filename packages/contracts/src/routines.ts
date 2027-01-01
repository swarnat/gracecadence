import { z } from "zod";
import { memberState } from "./groups.js";
import { personLabel } from "./people.js";
import {
  archiveDate,
  date,
  id,
  instant,
  name,
  revision,
  shortText,
} from "./scalars.js";

/** A state change of a membership; "LEFT" also stands for no membership. */
const membershipTrigger = z.object({
  kind: z.literal("MEMBERSHIP"),
  groupId: id,
  /** Null stands for any other state. */
  from: memberState.nullable(),
  to: memberState,
});
const personStatusTrigger = z.object({
  kind: z.literal("PERSON_STATUS"),
  from: id.nullable(),
  to: id,
});
export const routineTrigger = z
  .discriminatedUnion("kind", [membershipTrigger, personStatusTrigger])
  .refine(({ from, to }) => from !== to, "Wähle zwei verschiedene Status.");

/** The latest day a follow-up of a routine may be due. */
export const routineMaxDays = 365;
const routineFollowUp = z.object({
  title: name,
  note: z.string().trim().max(5000),
  dueInDays: z.number().int().min(0).max(routineMaxDays),
  /** Null leaves it to everybody who manages follow-ups of the person. */
  responsibleId: id.nullable(),
});
const definition = z.object({
  name,
  trigger: routineTrigger,
  /** The template of the mail to the person; null sends none. */
  templateId: id.nullable(),
  followUp: routineFollowUp.nullable(),
});
const acts = [
  (input: { templateId: string | null; followUp: object | null }) =>
    !!input.templateId || !!input.followUp,
  "Wähle eine Vorlage oder lege eine Aufgabe fest.",
] as const;
export const routineInput = definition.refine(...acts);
export const routineUpdateInput = definition
  .extend({ revision })
  .refine(...acts);
export const routineArchiveInput = z.object({ archived: z.boolean() });
export const routinePreviewPeopleFilter = z.object({ groupId: id.optional() });
export const routinePreviewInput = z.object({
  routine: routineInput,
  personId: id,
});

export const routine = definition.extend({
  id,
  revision,
  archivedAt: archiveDate,
  /** Names of what the trigger and the actions refer to. */
  groupName: z.string().nullable(),
  fromStatus: z.string().nullable(),
  toStatus: z.string().nullable(),
  templateName: z.string().nullable(),
  responsible: personLabel.nullable(),
});
const named = z.object({ id, name: z.string() });
/** What the actor may choose from. */
export const routineOptions = z.object({
  groups: named.array(),
  /** Whether routines for the status of people are allowed. */
  personStatus: z.boolean(),
  statuses: named.array(),
  templates: named.array(),
});
export const routineOutcome = z.enum(["WAITING", "DONE", "SKIPPED"]);
export const routineRun = z.object({
  id,
  /** Null for people whom the actor may not see. */
  person: personLabel.nullable(),
  createdAt: instant,
  outcome: routineOutcome,
});
/** What a routine would do for one person. */
export const routinePreview = z.object({
  mail: z
    .object({
      recipient: personLabel,
      /** People without an address get no mail. */
      /** Null if the actor may not know it. */
      hasAddress: z.boolean().nullable(),
      subject: shortText,
      text: z.string(),
      /** Placeholders of the template that stay empty. */
      missing: z.string().array(),
    })
    .nullable(),
  followUp: z
    .object({
      title: name,
      note: z.string(),
      dueOn: date,
      responsible: personLabel.nullable(),
    })
    .nullable(),
});

/** Written by the groups module when the state of a membership changes. */
export const membershipStateChanged = z.object({
  name: z.literal("membership.state-changed.v1"),
  eventId: id,
  groupId: id,
  personId: id,
  from: memberState,
  to: memberState,
  /** The first day of the new state. */
  effectiveOn: date,
});
/** Written by the people module when the status of a person changes. */
export const personStatusChanged = z.object({
  name: z.literal("person.status-changed.v1"),
  eventId: id,
  personId: id,
  from: id.nullable(),
  to: id.nullable(),
  effectiveOn: date,
});
export const routineEvent = z.discriminatedUnion("name", [
  membershipStateChanged,
  personStatusChanged,
]);

/**
 * Creates a routine. Needs `routine.manage` for the group, or globally for
 * the status of people. Errors: `not_found` for an unknown group, `invalid`
 * for user groups, an unknown status or template and a responsible person
 * without an account. One transaction.
 */
export const routinesCreateCommand = z.object({
  name: z.literal("routines.create.v1"),
  input: routineInput,
});
/**
 * Changes a routine; also applies to runs that still wait. Rights and errors
 * as for creating, for the old and the new trigger, plus `conflict` for an
 * outdated revision.
 */
export const routinesUpdateCommand = z.object({
  name: z.literal("routines.update.v1"),
  routineId: id,
  input: routineUpdateInput,
});
/** Pauses or resumes a routine. Waiting runs of a paused one do nothing. */
export const routinesArchiveCommand = z.object({
  name: z.literal("routines.archive.v1"),
  routineId: id,
  input: routineArchiveInput,
});
/** Lists the routines that the actor manages. */
export const routinesListQuery = z.object({
  name: z.literal("routines.list.v1"),
});
/** Lists what routines can refer to. Needs `routine.manage` somewhere. */
export const routinesGetOptionsQuery = z.object({
  name: z.literal("routines.get-options.v1"),
});
/** The latest runs of a routine, the newest first. */
export const routinesListRunsQuery = z.object({
  name: z.literal("routines.list-runs.v1"),
  routineId: id,
});
/**
 * Lists the people for a preview: with a group those who belong or belonged to
 * it, otherwise everybody, each time only whom the actor may see. Needs the
 * right to create such a routine and no right to read groups. Errors:
 * `not_found` for an unknown group, `invalid` for user groups.
 */
export const routinesListPreviewPeopleQuery = z.object({
  name: z.literal("routines.list-preview-people.v1"),
  groupId: id.nullable(),
});
/**
 * Shows the mail and the follow-up for one person without causing anything.
 * Needs the right to create the routine. Errors: `not_found` for people whom
 * the actor may not see or who never belonged to the group.
 */
export const routinesPreviewQuery = z.object({
  name: z.literal("routines.preview.v1"),
  input: routinePreviewInput,
});
/**
 * Moves the runs of a merged person; part of the merge. Where both have a run
 * of a routine for the same day, only one acts.
 */
export const transferRoutinesCommand = z.object({
  name: z.literal("routines.transfer-person.v1"),
  fromPersonId: id,
  toPersonId: id,
});

export type Routine = z.infer<typeof routine>;
export type RoutineInput = z.infer<typeof routineInput>;
export type RoutineTrigger = z.infer<typeof routineTrigger>;
export type RoutineOptions = z.infer<typeof routineOptions>;
export type RoutineRun = z.infer<typeof routineRun>;
export type RoutinePreview = z.infer<typeof routinePreview>;
export type MembershipStateChanged = z.infer<typeof membershipStateChanged>;
export type PersonStatusChanged = z.infer<typeof personStatusChanged>;
export type RoutineEvent = z.infer<typeof routineEvent>;
export type RoutinesCreateCommand = z.infer<typeof routinesCreateCommand>;
export type RoutinesUpdateCommand = z.infer<typeof routinesUpdateCommand>;
export type RoutinesArchiveCommand = z.infer<typeof routinesArchiveCommand>;
export type RoutinesListRunsQuery = z.infer<typeof routinesListRunsQuery>;
export type RoutinesListPreviewPeopleQuery = z.infer<
  typeof routinesListPreviewPeopleQuery
>;
export type RoutinesPreviewQuery = z.infer<typeof routinesPreviewQuery>;
export type TransferRoutinesCommand = z.infer<typeof transferRoutinesCommand>;
