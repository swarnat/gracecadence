import { z } from "zod";
import { groupState } from "./groups.js";
import { date, id, name, revision } from "./scalars.js";

/** Bounds of the numbers an offer accepts. */
export const offerCapacityRange = { min: 1, max: 10_000 } as const;
export const offerAgeRange = { min: 0, max: 120 } as const;
const occupyingRoleLimit = 25;

/**
 * The group type for registrations that the seed creates. Its first role is
 * the one that usually takes a place.
 */
export const defaultOfferType = {
  name: "Freizeit",
  purpose: "OFFER",
  roles: ["Teilnehmer", "Mitarbeit"],
} as const;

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
});
export const offerCreateInput = offerInput.extend({ groupId: id });
export const offerUpdateInput = offerInput.extend({ revision });
export const offer = offerInput.extend({ id, revision });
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
 * Lists the groups for registrations with their offers, without archived
 * groups. Right: `registration.manage`; only groups in its scope appear.
 * `groupId` narrows the list to that group.
 */
export const offersFilter = z.object({ groupId: id.optional() });
export const offersListQuery = z.object({
  name: z.literal("offers.list.v1"),
  ...offersFilter.shape,
});
/**
 * Lists the group types with the purpose OFFER, also unused ones.
 *
 * Right: `registration.manage` in any scope. Errors: `forbidden`.
 */
export const offerTypesListQuery = z.object({
  name: z.literal("offer-types.list.v1"),
});

export type OfferInput = z.infer<typeof offerInput>;
export type Offer = z.infer<typeof offer>;
export type OfferType = z.infer<typeof offerType>;
export type OfferGroup = z.infer<typeof offerGroup>;
export type OffersCreateCommand = z.infer<typeof offersCreateCommand>;
export type OffersUpdateCommand = z.infer<typeof offersUpdateCommand>;
export type OffersListQuery = z.infer<typeof offersListQuery>;
export type OfferTypesListQuery = z.infer<typeof offerTypesListQuery>;
