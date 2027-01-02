import { z } from "zod";
import { personLabel } from "./people.js";
import {
  archiveDate,
  date,
  email,
  id,
  instant,
  name,
  revision,
  shortText,
} from "./scalars.js";

const note = z.string().trim().max(5000);
const personName = z.object({ firstName: name, lastName: name });

/** Where a follow-up comes from. */
export const followUpSource = z.enum(["MANUAL", "CONTACT", "ROUTINE"]);

export const followUpInput = z.object({
  /** What to do, for example "Zum Kaffee einladen". */
  title: name,
  note,
  dueOn: date,
  /** Null leaves it to everybody who manages follow-ups of the person. */
  responsibleId: id.nullable(),
});
export const followUpCreateInput = followUpInput.extend({ personId: id });
export const followUpUpdateInput = followUpInput.extend({ revision });
export const followUpCompleteInput = z.object({
  revision,
  /** What came of it. */
  result: note,
});
export const followUpPostponeInput = z.object({ revision, dueOn: date });
export const followUp = z.object({
  id,
  title: name,
  note: z.string(),
  dueOn: date,
  revision,
  source: followUpSource,
  createdAt: instant,
  completedAt: archiveDate,
  result: z.string(),
  person: personLabel,
  /** Whether the actor may open the page of the person. */
  personVisible: z.boolean(),
  /**
   * How to reach the person. Null without the right to see it; whoever is
   * responsible for an open contact request sees it in any case.
   */
  contact: z
    .object({ email: z.string().nullable(), phone: z.string().nullable() })
    .nullable(),
  /** People who may be the same as somebody new, as far as visible. */
  possibleDuplicates: personLabel.array(),
  responsible: personLabel.nullable(),
  /** Whether the actor may finish and postpone it and change what to do. */
  canEdit: z.boolean(),
  /** Whether the actor may also hand it over and delete it. */
  canManage: z.boolean(),
});
export const followUpView = z.enum(["OWN", "UNASSIGNED", "ALL"]);
export const followUpsFilter = z.object({
  /** All readable ones of a person; otherwise the view decides. */
  personId: id.optional(),
  view: followUpView.default("OWN"),
  state: z.enum(["OPEN", "DONE"]).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export const followUpList = z.object({
  followUps: followUp.array(),
  hasMore: z.boolean(),
});

const contact = personName.extend({
  /** Names the request, so that repeating it creates one follow-up only. */
  id,
  email: email.nullable(),
  phone: shortText.nullable(),
  message: note.min(1),
  campusId: id.nullable(),
  occasionId: id.nullable(),
});
const reachable = [
  (input: { email: string | null; phone: string | null }) =>
    !!input.email || !!input.phone,
  "Gib eine E-Mail-Adresse oder Telefonnummer an.",
] as const;
export const staffContactInput = contact.refine(...reachable);
export const publicContactInput = contact
  .extend({
    /** Group or offer that the request is about, instead of campus and occasion. */
    groupId: id.optional(),
    consent: z.literal(true, "Bitte stimme der Verarbeitung zu."),
    /** Hidden from people. A request that fills it in is dropped. */
    website: z.string().max(1000),
  })
  .refine(...reachable);

const named = z.object({ id, name });
const text = z.string().trim().max(3000);
const occasions = z
  .object({
    /** Chosen by the client, so that rules can name a new occasion. */
    id,
    name,
  })
  .array()
  .max(30)
  .refine(
    (list) =>
      new Set(list.map((entry) => entry.name.toLowerCase())).size ===
      list.length,
    "Jeder Anlass braucht einen eigenen Namen.",
  );
/** Who takes care of requests; null stands for any campus or occasion. */
const route = z.object({
  campusId: id.nullable(),
  occasionId: id.nullable(),
  responsibleId: id,
});
export const contactSettingsInput = z
  .object({
    /** Whether the public form accepts requests. */
    enabled: z.boolean(),
    intro: text,
    /** What people agree to. */
    consent: text.min(1),
    occasions,
    routes: route.array().max(200),
    revision,
  })
  .refine(
    ({ routes }) =>
      new Set(
        routes.map(({ campusId, occasionId }) => `${campusId}/${occasionId}`),
      ).size === routes.length,
    {
      path: ["routes"],
      error: "Für jeden Standort und Anlass ist nur eine Regel möglich.",
    },
  )
  .refine(
    ({ routes, occasions }) =>
      routes.every(
        ({ occasionId }) =>
          !occasionId || occasions.some(({ id }) => id === occasionId),
      ),
    { path: ["routes"], error: "Eine Regel nennt einen unbekannten Anlass." },
  );
export const contactSettings = z.object({
  enabled: z.boolean(),
  intro: z.string(),
  consent: z.string(),
  occasions: named.array(),
  routes: route.extend({ responsible: personLabel }).array(),
  revision,
});
/** What the entry of a request offers. */
export const contactForm = z.object({
  campuses: named.array(),
  occasions: named.array(),
});
export const publicContactForm = contactForm.extend({
  parish: z.string(),
  enabled: z.boolean(),
  intro: z.string(),
  consent: z.string(),
  /** Name of the group or offer that the form is about. */
  group: name.nullable(),
});
export const publicContactFilter = z.object({ groupId: id.optional() });

/** What the form says until somebody changes it. */
export const contactDefaults = {
  enabled: false,
  intro: "Schreib uns, wir melden uns in den nächsten Tagen bei dir.",
  consent:
    "Ich bin einverstanden, dass die Gemeinde meine Angaben speichert, um meine Anfrage zu beantworten. Ich kann das jederzeit widerrufen, dann werden sie gelöscht.",
} as const;
/** Days until the answer to a request is due. */
export const contactDueDays = 3;

/**
 * Creates a follow-up for a person. Needs `followup.manage` for the person,
 * who must be visible. Tells the responsible person, who needs an account and
 * must be visible too. Errors: `not_found` for an unknown person, `invalid`
 * for an archived one and for a responsible person without an account. One
 * transaction with the notifications.
 */
export const followUpsCreateCommand = z.object({
  name: z.literal("followups.create.v1"),
  input: followUpCreateInput,
});
/**
 * Changes an open follow-up. The responsible person may always do that; only
 * `followup.manage` for the person allows handing it over, which tells the
 * new responsible person. Errors: `not_found` without access, `forbidden`
 * without the right, `conflict` for an outdated revision and for a finished
 * one. One transaction with the notifications.
 */
export const followUpsUpdateCommand = z.object({
  name: z.literal("followups.update.v1"),
  followUpId: id,
  input: followUpUpdateInput,
});
/** Finishes a follow-up with a note. Rights and errors as for the change. */
export const followUpsCompleteCommand = z.object({
  name: z.literal("followups.complete.v1"),
  followUpId: id,
  input: followUpCompleteInput,
});
/**
 * Moves the due day; the reminder comes again then. Rights and errors as for
 * the change, `invalid` for a day in the past.
 */
export const followUpsPostponeCommand = z.object({
  name: z.literal("followups.postpone.v1"),
  followUpId: id,
  input: followUpPostponeInput,
});
/**
 * Deletes a follow-up for good. Needs `followup.manage` for the person.
 * Errors: `not_found` without access. One transaction.
 */
export const followUpsDeleteCommand = z.object({
  name: z.literal("followups.delete.v1"),
  followUpId: id,
});
/**
 * Lists follow-ups: own ones without any right, others with `followup.read`
 * or `followup.manage` for the person. Open ones by their due day, finished
 * ones by when that happened.
 */
export const followUpsListQuery = z.object({
  name: z.literal("followups.list.v1"),
  filter: followUpsFilter,
});
/** Visible people with an account, who can be responsible. */
export const followUpsListAssigneesQuery = z.object({
  name: z.literal("followups.list-assignees.v1"),
});
/** Number of own due follow-ups and of visible ones without anybody. */
export const followUpsCountDueQuery = z.object({
  name: z.literal("followups.count-due.v1"),
});

/**
 * Enters the request of a guest without sign-in. Creates a person with the
 * status for guests and one follow-up for whoever the rules name, or for the
 * people who manage follow-ups, and tells them. Sends nothing to the guest.
 *
 * Limited per client address and in total. Errors: `not_found` while the form
 * is off, `invalid` for an unknown campus or occasion and for a group without
 * a public contact. A request about a group goes to that contact, if they still
 * have an account. Repeating an `id`
 * changes nothing. The answer does not tell whether people are known. One
 * transaction.
 */
export const followUpsRequestContactCommand = z.object({
  name: z.literal("followups.request-contact.v1"),
  input: publicContactInput,
});
/**
 * Enters a request that somebody made in person, with the same effects. Needs
 * `followup.manage` for the campus, or globally without one. Errors: `invalid`
 * for an unknown campus or occasion. One transaction.
 */
export const followUpsRecordContactCommand = z.object({
  name: z.literal("followups.record-contact.v1"),
  input: staffContactInput,
});
/**
 * The public form; empty while it is off. With a group it is about that group,
 * which fails with `not_found` unless the group is public and has a contact.
 * Without sign-in, limited.
 */
export const followUpsGetPublicFormQuery = z.object({
  name: z.literal("followups.get-public-form.v1"),
  ...publicContactFilter.shape,
});
/** Campuses and occasions for entering a request. Needs `followup.manage`. */
export const followUpsGetContactFormQuery = z.object({
  name: z.literal("followups.get-contact-form.v1"),
});
/** The form and its rules. Needs `settings.manage`. */
export const followUpsGetSettingsQuery = z.object({
  name: z.literal("followups.get-settings.v1"),
});
/**
 * Replaces the form, its occasions and rules. Needs `settings.manage`. Errors:
 * `invalid` for an unknown campus and for a responsible person without an
 * account, `conflict` for an outdated revision. One transaction.
 */
export const followUpsUpdateSettingsCommand = z.object({
  name: z.literal("followups.update-settings.v1"),
  input: contactSettingsInput,
});
/**
 * Creates the follow-up of a routine; part of its transaction. Without an
 * account of the responsible person it waits for whoever manages follow-ups.
 */
export const createRoutineFollowUpCommand = z.object({
  name: z.literal("followups.create-for-routine.v1"),
  input: followUpCreateInput.extend({ id }),
});
/** Moves the follow-ups of a merged person; part of the merge. */
export const transferFollowUpsCommand = z.object({
  name: z.literal("followups.transfer-person.v1"),
  fromPersonId: id,
  toPersonId: id,
});

/** Whom the public may ask about a group; null without such a contact. */
export type GroupContactOf = (groupId: string) => Promise<{
  name: string;
  campusId: string | null;
  personId: string;
} | null>;
export type FollowUpsGetPublicFormQuery = z.infer<
  typeof followUpsGetPublicFormQuery
>;
export type ContactForm = z.infer<typeof contactForm>;
export type ContactSettings = z.infer<typeof contactSettings>;
export type ContactSettingsInput = z.infer<typeof contactSettingsInput>;
export type FollowUp = z.infer<typeof followUp>;
export type FollowUpInput = z.infer<typeof followUpInput>;
export type FollowUpList = z.infer<typeof followUpList>;
export type FollowUpSource = z.infer<typeof followUpSource>;
export type FollowUpsFilter = z.infer<typeof followUpsFilter>;
export type PublicContactForm = z.infer<typeof publicContactForm>;
export type PublicContactInput = z.infer<typeof publicContactInput>;
export type StaffContactInput = z.infer<typeof staffContactInput>;
export type FollowUpsCreateCommand = z.infer<typeof followUpsCreateCommand>;
export type FollowUpsUpdateCommand = z.infer<typeof followUpsUpdateCommand>;
export type FollowUpsCompleteCommand = z.infer<typeof followUpsCompleteCommand>;
export type FollowUpsPostponeCommand = z.infer<typeof followUpsPostponeCommand>;
export type FollowUpsDeleteCommand = z.infer<typeof followUpsDeleteCommand>;
export type FollowUpsListQuery = z.infer<typeof followUpsListQuery>;
export type FollowUpsRequestContactCommand = z.infer<
  typeof followUpsRequestContactCommand
>;
export type FollowUpsRecordContactCommand = z.infer<
  typeof followUpsRecordContactCommand
>;
export type FollowUpsUpdateSettingsCommand = z.infer<
  typeof followUpsUpdateSettingsCommand
>;
export type CreateRoutineFollowUpCommand = z.infer<
  typeof createRoutineFollowUpCommand
>;
export type TransferFollowUpsCommand = z.infer<typeof transferFollowUpsCommand>;
