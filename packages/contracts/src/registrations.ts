import { z } from "zod";
import { customValues, formField } from "./event-data.js";
import { publicProfile, type PublicProfile } from "./group-publication.js";
import { groupState } from "./groups.js";
import { personLabel } from "./people.js";
import { permissions } from "./permission-catalog.js";
import { date, id, instant, name, previewLimit, revision } from "./scalars.js";

/** Bounds of the numbers an offer accepts. */
export const offerCapacityRange = { min: 1, max: 10_000 } as const;
export const offerAgeRange = { min: 0, max: 120 } as const;
const occupyingRoleLimit = 25;
export const offerDescriptionLimit = 5000;

/**
 * The group type for registrations that the seed creates. Its first role is
 * the one that usually takes a place.
 */
export const defaultOfferType = {
  name: "Freizeit",
  purpose: "OFFER",
  roles: ["Teilnehmer", "Mitarbeit"],
} as const;

/** Groups whose offers are expected to have a number of participants. */
export const attendanceStates = [
  "ACTIVE",
  "ENDED",
] as const satisfies readonly z.infer<typeof groupState>[];
/** Far more than any offer has, to catch typing errors. */
export const attendedLimit = 100_000;
const attendedCount = z.number().int().min(0).max(attendedLimit);

export const offerApproval = z.enum(["AUTOMATIC", "MANUAL"]);
const age = z.number().int().min(offerAgeRange.min).max(offerAgeRange.max);

/**
 * How people register for a group. `deadline` is the last day of registration
 * and the period includes both of its days, all in the parish time zone. Ages
 * count on `startsOn`; null leaves that side open.
 */
export const offerInput = z.object({
  startsOn: date,
  endsOn: date,
  deadline: date,
  capacity: z
    .number()
    .int()
    .min(offerCapacityRange.min)
    .max(offerCapacityRange.max),
  /** Members with other roles, such as staff, take no place. */
  occupyingRoleIds: z.array(id).min(1).max(occupyingRoleLimit),
  approval: offerApproval,
  /** Nobody on the waiting list may overtake siblings who wait for places. */
  strictOrder: z.boolean(),
  minAge: age.nullable(),
  maxAge: age.nullable(),
  /** Plain text for the public page. */
  description: z.string().trim().max(offerDescriptionLimit),
});
export const offerCreateInput = offerInput.extend({
  groupId: id,
  description: offerInput.shape.description.default(""),
});
export const offerUpdateInput = offerInput.extend({ revision });
export const offer = offerInput.extend({
  id,
  revision,
  published: z.boolean(),
  /** How many people really took part; null until somebody enters it. */
  attended: attendedCount.nullable(),
});
export const offerAttendance = offer.pick({ attended: true, revision: true });
export const offerPublication = offer.pick({ published: true });
/**
 * Security levels a form field can have. Nobody sees answers below the level
 * of `registration.read`, so lower levels would promise too much.
 */
export const offerFieldLevelRange = {
  min: permissions["registration.read"].level,
  max: 5,
  /** For new fields, which often ask for health data. */
  suggested: 4,
} as const;
/** A question of the registration form; `level` is needed to see its answers. */
export const offerField = formField.extend({
  level: z
    .number()
    .int()
    .min(offerFieldLevelRange.min)
    .max(offerFieldLevelRange.max),
});
/** The fields in their order; `revision` is the one of the offer. */
export const offerFields = z.object({ revision, fields: offerField.array() });

/** A group type that new offers can have, with its roles. */
export const offerType = z.object({
  id,
  name,
  roles: z.array(z.object({ id, name })),
});
/** A group for registrations; `offer` is null until it is configured. */
export const offerGroup = z.object({
  id,
  name,
  state: groupState,
  type: offerType.pick({ id: true, name: true }),
  roles: offerType.shape.roles,
  offer: offer.nullable(),
  /** Whether the actor may see who registered. */
  canRead: z.boolean(),
  /** Whether the actor may change the offer and decide on registrations. */
  canManage: z.boolean(),
  /** Whether the actor may publish and withdraw the offer. */
  canPublish: z.boolean(),
});

/**
 * Configures the registration of a group whose type has the purpose OFFER.
 *
 * Right: `registration.manage` for the group. Errors: `not_found` for an
 * unknown group, `invalid` for another purpose, an archived group, a foreign
 * role or a contradictory period, deadline or age range, `conflict` if the
 * group already has an offer. One write transaction.
 */
export const offersCreateCommand = z.object({
  name: z.literal("offers.create.v1"),
  input: offerCreateInput,
});
/**
 * Replaces the configuration of an offer; its group stays the same.
 *
 * Right: `registration.manage` for the group. Errors: `not_found`, `invalid`
 * as for creating, `conflict` for an outdated revision. One write transaction.
 */
export const offersUpdateCommand = z.object({
  name: z.literal("offers.update.v1"),
  offerId: id,
  input: offerUpdateInput,
});
/**
 * Publishes an offer or withdraws it. Anybody may see a published offer while
 * its group is active and until it ends, and everybody with an account may
 * register for it. Registrations stay when it is withdrawn.
 *
 * Right: `registration.publish` for the group. Errors: `not_found`, `invalid`
 * for publishing in a group that is not active. Repeating the call changes
 * nothing. One write transaction.
 */
export const offersPublishCommand = z.object({
  name: z.literal("offers.publish.v1"),
  offerId: id,
  ...offerPublication.shape,
});
/**
 * Records how many people took part, or clears the number with null. Only a
 * sum without names is stored.
 *
 * Right: `registration.manage` for the group. Errors: `not_found`, `invalid`
 * before the offer starts, `conflict` for an outdated revision. One write
 * transaction.
 */
export const offersRecordAttendanceCommand = z.object({
  name: z.literal("offers.record-attendance.v1"),
  offerId: id,
  input: offerAttendance,
});
/**
 * Lists the groups for registrations with their offers, without archived
 * groups. Right: `registration.read`, `registration.manage` or
 * `registration.publish`; only groups in their scope appear.
 * `groupId` narrows the list to that group.
 */
export const offersFilter = z.object({ groupId: id.optional() });
export const offersListQuery = z.object({
  name: z.literal("offers.list.v1"),
  ...offersFilter.shape,
});
/**
 * Replaces the fields of the registration form, in the given order. Fields
 * that are left out become archived and keep the answers given before.
 *
 * Right: `registration.manage` for the group; to lower the level of a field
 * the right must have the previous level. Errors: `not_found` for an unknown
 * offer, `invalid` for an archived group, repeated fields, missing or repeated
 * options, a changed kind or more than 30 active fields, `conflict` for an
 * outdated revision or a field of another offer. One write transaction.
 */
export const offerFieldsReplaceCommand = z.object({
  name: z.literal("offer-fields.replace.v1"),
  offerId: id,
  input: offerFields,
});
/**
 * Lists the fields of the registration form, also archived ones.
 *
 * Right: `registration.manage` for the group. Errors: `not_found`, `forbidden`.
 */
export const offerFieldsListQuery = z.object({
  name: z.literal("offer-fields.list.v1"),
  offerId: id,
});
/**
 * Lists the group types with the purpose OFFER, also unused ones.
 *
 * Right: `registration.manage` in any scope. Errors: `forbidden`.
 */
export const offerTypesListQuery = z.object({
  name: z.literal("offer-types.list.v1"),
});

/**
 * REQUESTED waits for a decision of the staff, WAITLISTED for a free place,
 * which it gets without another decision.
 * Only a CONFIRMED registration makes the person a member of the group.
 */
export const registrationState = z.enum([
  "REQUESTED",
  "WAITLISTED",
  "CONFIRMED",
  "REJECTED",
  "CANCELLED",
]);
const registrationEntryLimit = 10;

/** `id` names the submission, so that repeating it registers nobody twice. */
export const registrationInput = z.object({
  id,
  offerId: id,
  entries: z
    .array(z.object({ personId: id, roleId: id, values: customValues }))
    .min(1)
    .max(registrationEntryLimit),
});
export const registration = z.object({
  id,
  person: personLabel,
  state: registrationState,
  submittedAt: instant,
});
/** An offer as people see it who may register for it. */
export const openOffer = offerInput
  .pick({
    startsOn: true,
    endsOn: true,
    deadline: true,
    approval: true,
    minAge: true,
    maxAge: true,
  })
  .extend({
    id,
    name,
    type: name,
    /** Whether the actor may register somebody today. */
    open: z.boolean(),
    /** Whether the actor may also register others, with or without a record. */
    manageable: z.boolean(),
    /** Whether the actor may still cancel the registrations below. */
    cancellable: z.boolean(),
    freePlaces: z.number().int().min(0),
    /** The roles a registration can have. */
    roles: offerType.shape.roles,
    fields: formField.array(),
    /** Registrations of the actor and their children, without ended ones. */
    registrations: registration.array(),
  });
/** An offer as everybody sees it, without anything about people. */
export const publicOffer = openOffer
  .pick({
    id: true,
    name: true,
    type: true,
    startsOn: true,
    endsOn: true,
    deadline: true,
    approval: true,
    minAge: true,
    maxAge: true,
    open: true,
    freePlaces: true,
  })
  .extend({
    description: offerInput.shape.description,
    ...publicProfile.shape,
  });
/** The same offer with what the registration form needs. */
export const publicOfferDetails = publicOffer.extend(
  openOffer.pick({ roles: true, fields: true }).shape,
);
export const publicOfferFilter = z.object({ limit: previewLimit });
/**
 * Lists the published offers that have not ended, without sign-in. Limited per
 * client address.
 */
export const offersListPublicQuery = z.object({
  name: z.literal("offers.list-public.v1"),
  filter: publicOfferFilter,
});
/**
 * One of these offers with its registration form, without sign-in. Errors: `not_found` for an unknown
 * offer and for one that is not or no longer public. Limited per client
 * address.
 */
export const offersGetPublicQuery = z.object({
  name: z.literal("offers.get-public.v1"),
  offerId: id,
});
export const ownRegistrations = z.object({
  /** Whom the actor may register: themselves first, then their children. */
  people: personLabel.array(),
  offers: openOffer.array(),
});

/**
 * Registers the actor or their children for an offer. The entries of one call
 * stay together: they get places at the same time or wait together. With
 * automatic approval the free places go to the waiting registrations in their
 * order; a confirmed one starts a membership in the group today.
 *
 * Right: `registration.apply` for the group; none for a published offer.
 * Errors: `not_found` for an
 * unknown offer, `forbidden` for other people, `invalid` after the deadline,
 * for a group that is not active, an age outside the limits, a role that takes
 * no place or invalid answers, `conflict` for people who already take part and
 * for an `id` used for another submission. Repeating a submission returns its
 * registrations. One write transaction, one submission per offer at a time.
 */
export const registrationsSubmitCommand = z.object({
  name: z.literal("registrations.submit.v1"),
  input: registrationInput,
});
/**
 * Lists the offers that have not ended and that the actor may register for,
 * with the registrations of the actor and their children. Offers with such a
 * registration appear without the right, too.
 *
 * Right: `registration.apply`; without it only published offers are open.
 */
export const registrationsListOwnQuery = z.object({
  name: z.literal("registrations.list-own.v1"),
});
/**
 * Cancels one registration. A confirmed one also ends the membership today,
 * and the free places go to the waiting registrations. Other people of the
 * same submission stay registered.
 *
 * Right: none for the actor's own registration, their children's and those
 * they submitted, up to the deadline; `registration.manage` for the group at
 * any time. Errors: `not_found` for an unknown registration, `forbidden` for
 * other people's, `invalid` after the deadline, `conflict` for a rejected one.
 * Repeating the call changes nothing. One write transaction with the
 * membership, the places given away, their outbox events and mails.
 */
export const registrationsCancelCommand = z.object({
  name: z.literal("registrations.cancel.v1"),
  registrationId: id,
});
/** `contactId` is the person who hears about the registration later. */
export const contactRegistrationInput = registrationInput
  .omit({ offerId: true })
  .extend({ contactId: id });
/** What the staff needs to register a contact person or their children. */
export const registrationForm = z.object({
  /** The contact person first, then their children, as far as visible. */
  people: personLabel.array(),
  ...openOffer.pick({ roles: true, fields: true, minAge: true, maxAge: true })
    .shape,
});
/** Without a contact person the form is for people who are not known yet. */
export const registrationFormFilter = z.object({ contactId: id.optional() });
/**
 * Loads the form with which the staff registers a contact person or their
 * children. Without a contact person `people` is empty.
 *
 * Rights: `registration.manage` for the group and `person.read` for the
 * contact person; children appear from level 2 for the contact person and with
 * `person.read` for the child. Errors: `not_found` for an unknown offer or a
 * contact person who is not visible, `forbidden`.
 */
export const registrationsGetFormQuery = z.object({
  name: z.literal("registrations.get-form.v1"),
  offerId: id,
  ...registrationFormFilter.shape,
});
/**
 * Registers a contact person or their children on their behalf, for example
 * after a call. The submission belongs to the contact person, who gets later
 * mails and may cancel it. It counts as accepted, also with manual approval,
 * and gets places or waits like any other. Possible after the deadline until
 * the offer ends.
 *
 * Rights: as for the form. Errors: `not_found` as for the form, `forbidden` for
 * other people, `invalid` after the offer has ended and otherwise as for
 * `registrations.submit.v1`, also `conflict`. Repeating a submission returns
 * its registrations. One write transaction, one submission per offer at a time.
 */
export const registrationsRegisterCommand = z.object({
  name: z.literal("registrations.register.v1"),
  offerId: id,
  input: contactRegistrationInput,
});
/** A registration as the staff sees it. */
export const offerRegistration = registration.extend({
  /** Registrations of one submission stay together. */
  submissionId: id,
  submittedBy: personLabel,
  /** Whether it was entered for people without an account or a record. */
  guest: z.boolean(),
  /** People created for the submission who may be known already. */
  possibleDuplicates: personLabel.array(),
  role: z.object({ id, name }),
  /** Confirmed, but the person no longer takes part. */
  left: z.boolean(),
  /** Answers by the id of the field, without those the actor may not see. */
  values: customValues,
});
export const offerRegistrations = z.object({
  /** The fields whose answers the actor may see; archived ones if answered. */
  fields: offerField.array(),
  freePlaces: z.number().int().min(0),
  /** In the order in which places are given away. */
  registrations: offerRegistration.array(),
});
/**
 * Lists all registrations for an offer, also ended ones.
 *
 * Right: `registration.read` or `registration.manage` for the group. Answers
 * appear only up to the level of `registration.read`. Errors: `not_found`,
 * `forbidden`.
 */
export const registrationsListQuery = z.object({
  name: z.literal("registrations.list.v1"),
  offerId: id,
});
/** The same registrations and answers as CSV, with the same rights. */
export const registrationsExportCsvQuery = z.object({
  name: z.literal("registrations.export-csv.v1"),
  offerId: id,
});
/**
 * Accepts a submission. It gets places if enough are free and is on the
 * waiting list otherwise, from where it moves up without another decision.
 *
 * Right: `registration.manage` for the group. Errors: `not_found`, `invalid`
 * after the offer has ended, `conflict` if nobody of the submission takes part
 * any more. Repeating the call changes nothing. One write transaction with the
 * memberships, the outbox events and mails.
 */
export const registrationsApproveCommand = z.object({
  name: z.literal("registrations.approve.v1"),
  submissionId: id,
});
/**
 * Puts a waiting submission in front of all others of the offer and gives away
 * free places.
 *
 * Right: `registration.manage` for the group. Errors: `not_found`, `conflict`
 * if it is not on the waiting list. One write transaction.
 */
export const registrationsPrioritizeCommand = z.object({
  name: z.literal("registrations.prioritize.v1"),
  submissionId: id,
});
/**
 * Rejects one registration that has no place yet and tells the person who
 * submitted it. Other people of the submission stay registered.
 *
 * Right: `registration.manage` for the group. Errors: `not_found`, `conflict`
 * for a confirmed or cancelled one. Repeating the call changes nothing. One
 * write transaction with the mail.
 */
export const registrationsRejectCommand = z.object({
  name: z.literal("registrations.reject.v1"),
  registrationId: id,
});
/**
 * Deletes one registration with its answers for good. Before the offer ends,
 * an active one is cancelled first, so that its place goes to the waiting
 * list. The membership and the person stay. A guest without other
 * registrations keeps only the first name and an initial; the same goes for
 * the guest who submitted it.
 *
 * Right: `registration.manage` for the group. Error: `not_found`. One write
 * transaction.
 */
export const registrationsDeleteCommand = z.object({
  name: z.literal("registrations.delete.v1"),
  registrationId: id,
});
export type RegistrationsDeleteCommand = z.infer<
  typeof registrationsDeleteCommand
>;
/**
 * Gives free places to waiting registrations after another module changed who
 * takes part: in the offer of a group, or in all offers of a person. The
 * caller has checked the rights; part of its transaction.
 */
export const assignPlacesCommand = z.object({
  name: z.literal("registrations.assign-places.v1"),
  changed: z.union([
    z.object({ groupId: id }).strict(),
    z.object({ personId: id }).strict(),
  ]),
});
/** Names of the domain events that the registration outbox records. */
export const registrationOutboxEvents = {
  /** A waiting registration got a place. */
  promoted: "registration.promoted.v1",
} as const;
/** Moves the registrations of a merged person; part of the merge. */
export const transferRegistrationsCommand = z.object({
  name: z.literal("registrations.transfer-person.v1"),
  fromPersonId: id,
  toPersonId: id,
});

/**
 * The day whose members matter: the first day before the offer starts, today
 * while it runs and the last day afterwards.
 */
export function offerDay(
  { startsOn, endsOn }: Pick<OfferInput, "startsOn" | "endsOn">,
  today: string,
) {
  if (today < startsOn) return startsOn;
  return today > endsOn ? endsOn : today;
}

/** Number of people whose role takes a place. */
export function takenPlaces(
  members: readonly { personId: string; roleId: string }[],
  { occupyingRoleIds }: Pick<OfferInput, "occupyingRoleIds">,
) {
  return new Set(
    members
      .filter(({ roleId }) => occupyingRoleIds.includes(roleId))
      .map(({ personId }) => personId),
  ).size;
}

export type OfferInput = z.infer<typeof offerInput>;
export type Offer = z.infer<typeof offer>;
export type OfferType = z.infer<typeof offerType>;
export type OfferGroup = z.infer<typeof offerGroup>;
export type OfferField = z.infer<typeof offerField>;
export type OfferFields = z.infer<typeof offerFields>;
export type OfferFieldsReplaceCommand = z.infer<
  typeof offerFieldsReplaceCommand
>;
export type OfferFieldsListQuery = z.infer<typeof offerFieldsListQuery>;
export type OffersCreateCommand = z.infer<typeof offersCreateCommand>;
export type OffersUpdateCommand = z.infer<typeof offersUpdateCommand>;
export type OffersRecordAttendanceCommand = z.infer<
  typeof offersRecordAttendanceCommand
>;
export type OffersPublishCommand = z.infer<typeof offersPublishCommand>;
/** The campus, title image and contact of groups with an offer, by group. */
export type OfferProfiles = (
  groupIds: string[],
) => Promise<Map<string, PublicProfile>>;
export type PublicOffer = z.infer<typeof publicOffer>;
export type PublicOfferDetails = z.infer<typeof publicOfferDetails>;
export type OffersListPublicQuery = z.infer<typeof offersListPublicQuery>;
export type OffersGetPublicQuery = z.infer<typeof offersGetPublicQuery>;
export type OffersListQuery = z.infer<typeof offersListQuery>;
export type OfferTypesListQuery = z.infer<typeof offerTypesListQuery>;
export type Registration = z.infer<typeof registration>;
export type RegistrationInput = z.infer<typeof registrationInput>;
export type RegistrationState = z.infer<typeof registrationState>;
export type OpenOffer = z.infer<typeof openOffer>;
export type OwnRegistrations = z.infer<typeof ownRegistrations>;
export type RegistrationsSubmitCommand = z.infer<
  typeof registrationsSubmitCommand
>;
export type RegistrationForm = z.infer<typeof registrationForm>;
export type RegistrationsGetFormQuery = z.infer<
  typeof registrationsGetFormQuery
>;
export type RegistrationsRegisterCommand = z.infer<
  typeof registrationsRegisterCommand
>;
export type OfferRegistration = z.infer<typeof offerRegistration>;
export type OfferRegistrations = z.infer<typeof offerRegistrations>;
export type RegistrationsListQuery = z.infer<typeof registrationsListQuery>;
export type RegistrationsExportCsvQuery = z.infer<
  typeof registrationsExportCsvQuery
>;
export type RegistrationsApproveCommand = z.infer<
  typeof registrationsApproveCommand
>;
export type RegistrationsPrioritizeCommand = z.infer<
  typeof registrationsPrioritizeCommand
>;
export type RegistrationsRejectCommand = z.infer<
  typeof registrationsRejectCommand
>;
export type RegistrationsCancelCommand = z.infer<
  typeof registrationsCancelCommand
>;
export type AssignPlacesCommand = z.infer<typeof assignPlacesCommand>;
export type RegistrationsListOwnQuery = z.infer<
  typeof registrationsListOwnQuery
>;
export type TransferRegistrationsCommand = z.infer<
  typeof transferRegistrationsCommand
>;
