import { z } from "zod";
import {
  date,
  email,
  id,
  instant,
  longText,
  name,
  shortText,
} from "./scalars.js";

export const personFields = {
  firstName: 1,
  lastName: 1,
  campusId: 2,
  statusId: 2,
  birthDate: 2,
  email: 3,
  phone: 3,
  address: 3,
  leaderNote: 4,
  officeNote: 5,
} as const;
export type PersonField = keyof typeof personFields;

export const personInput = z.object({
  firstName: name,
  lastName: name,
  email: email.nullable().optional(),
  phone: shortText.nullable().optional(),
  address: shortText.nullable().optional(),
  birthDate: date.nullable().optional(),
  leaderNote: longText.nullable().optional(),
  officeNote: longText.nullable().optional(),
  campusId: id.nullable().optional(),
  statusId: id.nullable().optional(),
});

export const personPatch = personInput.partial();

export const relationKind = z.enum(["SPOUSE", "PARENT", "CHILD"]);

export const relationshipInput = z.object({ targetId: id, kind: relationKind });

export const invitation = z.object({
  email: z.string(),
  state: z.enum([
    "OPEN",
    "ACCEPTED",
    "EXPIRED",
    "FAILED",
    "VERIFICATION_REQUIRED",
  ]),
  requiresVerification: z.boolean().optional(),
  hasAccount: z.boolean(),
  /** The address the account signs in with, if the person has another one. */
  loginEmail: z.string().nullable(),
  createdAt: instant.nullable(),
  expiresAt: instant.nullable(),
});

export const peopleCreateCommand = z.object({
  name: z.literal("people.create.v1"),
  input: personInput,
});
/** Status of people who registered without an account. */
export const guestStatusName = "Gast";
/**
 * Creates people who are new to the parish, for example after a registration
 * without an account. The caller has checked who they are; part of its
 * transaction. Returns the ids in the given order.
 */
export const createGuestsCommand = z.object({
  name: z.literal("people.create-guests.v1"),
  people: z
    .array(
      personInput.pick({ firstName: true, lastName: true }).extend({
        email: email.nullable(),
        phone: shortText.nullable(),
        birthDate: date.nullable(),
        campusId: id.nullable().optional(),
        /** Links them as a child of the first person. */
        child: z.boolean().optional(),
      }),
    )
    .min(1),
});
/**
 * Reduces guests to their first name and the initial of their last name after
 * their registrations were deleted, so that lists of a group still make sense.
 * Contact data, birth date, notes and relationships go, also from duplicates
 * and from earlier entries of the audit log. Skips everybody who does not have
 * the status for guests, has an account or was asked for a service. The caller
 * has checked that nothing else needs the data; part of its transaction.
 */
export const shortenGuestsCommand = z.object({
  name: z.literal("people.shorten-guests.v1"),
  personIds: id.array(),
});
export const peopleUpdateCommand = z.object({
  name: z.literal("people.update.v1"),
  personId: id,
  input: personPatch,
});
export const peopleArchiveCommand = z.object({
  name: z.literal("people.archive.v1"),
  personId: id,
});
export const peopleRestoreCommand = z.object({
  name: z.literal("people.restore.v1"),
  personId: id,
});
/**
 * Deletes an archived person for good, together with the duplicates merged
 * into them, the account, memberships, relationships, services, absences and
 * registrations. The audit log keeps that records existed, without contents.
 *
 * Rights: `person.delete`, reading the person and `access.manage` for members
 * of user groups. Errors: `not_found`, `conflict` unless archived. One write
 * transaction across all modules.
 */
export const peopleDeleteCommand = z.object({
  name: z.literal("people.delete.v1"),
  personId: id,
});
export type PeopleDeleteCommand = z.infer<typeof peopleDeleteCommand>;
export const personCommand = z.discriminatedUnion("name", [
  peopleCreateCommand,
  peopleUpdateCommand,
  peopleArchiveCommand,
  peopleRestoreCommand,
]);

export const peopleAddRelationshipCommand = z.object({
  name: z.literal("people.add-relationship.v1"),
  personId: id,
  input: relationshipInput,
});
export const peopleArchiveRelationshipCommand = z.object({
  name: z.literal("people.archive-relationship.v1"),
  personId: id,
  relationshipId: id,
});
export const relationshipCommand = z.discriminatedUnion("name", [
  peopleAddRelationshipCommand,
  peopleArchiveRelationshipCommand,
]);

export const sendInvitationInput = z.object({
  /** The address the sender checked; required to renew an account. */
  email: email.optional(),
});
/**
 * Sends an invitation to the address of the person. For somebody with an
 * account, accepting it sets up the account anew.
 *
 * Right: `person.invite` with level 3, `access.manage` to renew an account.
 * Errors: `forbidden`, `invalid` without an address, `conflict` if the address
 * belongs to another account or is no longer the checked one. One write
 * transaction with the mail.
 */
export const sendInvitationCommand = z.object({
  name: z.literal("people.send-invitation.v1"),
  personId: id,
  input: sendInvitationInput,
});

export const getInvitationQuery = z.object({
  name: z.literal("people.get-invitation.v1"),
  personId: id,
});

export type PersonCommand = z.infer<typeof personCommand>;
export type CreateGuestsCommand = z.infer<typeof createGuestsCommand>;
export type ShortenGuestsCommand = z.infer<typeof shortenGuestsCommand>;
export type PersonInput = z.infer<typeof personInput>;
export type PersonPatch = z.infer<typeof personPatch>;
export type RelationshipCommand = z.infer<typeof relationshipCommand>;
export type Invitation = z.infer<typeof invitation>;
export type SendInvitationCommand = z.infer<typeof sendInvitationCommand>;
export type GetInvitationQuery = z.infer<typeof getInvitationQuery>;

export const personField = z.enum(
  Object.keys(personFields) as [
    keyof typeof personFields,
    ...(keyof typeof personFields)[],
  ],
);

export const importPreviewInput = z.object({
  csv: z.string().min(1).max(500000),
});
export const mapping = z.partialRecord(personField, z.string().max(200));
export const importInput = importPreviewInput.extend({ mapping });
export const importCommit = importInput.extend({
  rows: z.array(z.number().int().positive()).max(1000),
});
export const importPreview = z.object({
  headers: z.array(z.string()),
  rows: z.array(
    z.object({
      row: z.number(),
      values: z.partialRecord(personField, z.string().nullable()),
      valid: z.boolean(),
      duplicates: z.array(z.string()),
    }),
  ),
});
export const imported = z.object({ count: z.number().int() });

export const importPeopleCommand = z.object({
  name: z.literal("people.import-csv.v1"),
  input: importCommit,
});
export const previewPeopleImportQuery = z.object({
  name: z.literal("people.preview-import.v1"),
  input: importInput,
});
export type ImportPeopleCommand = z.infer<typeof importPeopleCommand>;
export type PreviewPeopleImportQuery = z.infer<typeof previewPeopleImportQuery>;
export type PersonImportPreview = z.infer<typeof importPreview>;

const boolQuery = z.enum(["true", "false"]).optional();
export const peopleQuery = z.object({
  q: z.string().trim().max(200).optional(),
  campusId: id.optional(),
  statusId: id.optional(),
  groupId: id.optional(),
  /** Name of a role in the group or in any visible one, as of today. */
  role: z.string().trim().max(150).optional(),
  archived: boolQuery,
});

export const viewInput = z.object({
  name,
  filters: peopleQuery,
  columns: z.array(personField).max(10),
});
export const savedView = viewInput.extend({ id });

export const mergeInput = z.object({
  sourceId: id,
  takeFromSource: z.array(personField).max(10),
});

export const mergePeopleCommand = z.object({
  name: z.literal("people.merge-duplicates.v1"),
  personId: id,
  input: mergeInput,
});

export const peopleSaveViewCommand = z.object({
  name: z.literal("people.save-view.v1"),
  input: viewInput,
});
export const peopleArchiveViewCommand = z.object({
  name: z.literal("people.archive-view.v1"),
  viewId: id,
});
export const personViewCommand = z.discriminatedUnion("name", [
  peopleSaveViewCommand,
  peopleArchiveViewCommand,
]);

export const peopleSearchQuery = z.object({
  name: z.literal("people.search.v1"),
  filter: peopleQuery,
});
/**
 * Names of all active people the actor may see, for choosing somebody. Other
 * fields stay out, so that a simple choice does not hand over contact data.
 */
export const peopleListNamesQuery = z.object({
  name: z.literal("people.list-names.v1"),
});
export const peopleGetDetailsQuery = z.object({
  name: z.literal("people.get-details.v1"),
  personId: id,
});
export const peopleGetActivityQuery = z.object({
  name: z.literal("people.get-activity.v1"),
  personId: id,
});
export const peopleGetHistoryQuery = z.object({
  name: z.literal("people.get-history.v1"),
  personId: id,
});
export const peopleExportCsvQuery = z.object({
  name: z.literal("people.export-csv.v1"),
  filter: peopleQuery,
});
export const peopleListMailRecipientsQuery = z.object({
  name: z.literal("people.list-mail-recipients.v1"),
  filter: peopleQuery.omit({ archived: true }),
  /** An own saved view that people must also match. */
  viewId: id.optional(),
  /** Letters also reach people without a mail address. */
  letters: z.boolean(),
});
export const peopleListViewsQuery = z.object({
  name: z.literal("people.list-views.v1"),
});
export const peopleQueries = z.discriminatedUnion("name", [
  peopleSearchQuery,
  peopleListNamesQuery,
  peopleGetDetailsQuery,
  peopleGetActivityQuery,
  peopleGetHistoryQuery,
  peopleExportCsvQuery,
  peopleListMailRecipientsQuery,
  peopleListViewsQuery,
]);

export type MergePeopleCommand = z.infer<typeof mergePeopleCommand>;
export type PersonViewCommand = z.infer<typeof personViewCommand>;
export type PersonViewInput = z.infer<typeof viewInput>;
export type PeopleQuery = z.infer<typeof peopleQueries>;

export const person = personInput.extend({
  id,
  archivedAt: instant.nullable(),
});
export const personLabel = person.pick({
  id: true,
  firstName: true,
  lastName: true,
});
export type PersonLabel = z.infer<typeof personLabel>;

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
  canDelete: z.boolean(),
  canDisclose: z.boolean(),
});
