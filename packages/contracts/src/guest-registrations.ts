import { z } from "zod";
import { customValues } from "./event-data.js";
import { publicOffer, registration } from "./registrations.js";
import { date, email, id, name, shortText, token } from "./scalars.js";

export const guestEntryLimit = 10;

const guestName = z.object({ firstName: name, lastName: name });
/** What a guest enters. */
export const guestDetails = z.object({
  /** Gets the mails and manages the registration. */
  contact: guestName.extend({ email, phone: shortText.nullable() }),
  entries: z
    .array(
      z.object({
        /** Null for the contact themselves. */
        person: guestName.nullable(),
        /** Needed if the offer has age limits. */
        birthDate: date.nullable(),
        roleId: id,
        values: customValues,
      }),
    )
    .min(1)
    .max(guestEntryLimit),
});
/** `id` names the request, so that repeating it sends one mail only. */
export const guestRegistrationInput = guestDetails.extend({
  id,
  /** Hidden from people. Whoever fills it in gets no mail. */
  website: z.string().max(1000),
});

/**
 * Takes a registration without an account and mails a link to confirm it. It
 * takes no place and creates nobody before that. After 24 hours the link
 * expires and the details are cleared.
 *
 * Without sign-in, limited per client address and per mail address. Errors:
 * `not_found` for an offer that is not public, `invalid` after the deadline
 * and for repeated people, a wrong age, role or answer, `conflict` for an `id`
 * used with other details. The answer does not tell whether people are known.
 * One write transaction with the mail.
 */
export const registrationsRequestGuestCommand = z.object({
  name: z.literal("registrations.request-guest.v1"),
  offerId: id,
  input: guestRegistrationInput,
});
/** The registration that belongs to a mailed link, and nothing else. */
export const guestRegistration = z.object({
  offer: publicOffer.pick({
    name: true,
    type: true,
    startsOn: true,
    endsOn: true,
    deadline: true,
  }),
  confirmed: z.boolean(),
  /** Who is to be registered; empty once confirmed. */
  people: guestName.array(),
  /** Empty until confirmed. */
  registrations: registration.array(),
  /** Whether the registrations can still be cancelled with the link. */
  cancellable: z.boolean(),
});
/**
 * Shows the registration of a mailed link, without sign-in. Errors:
 * `not_found` for an unknown link, `invalid` for an expired one: 24 hours
 * without confirmation or after the offer has ended. Limited per client
 * address.
 */
export const registrationsPreviewGuestQuery = z.object({
  name: z.literal("registrations.preview-guest.v1"),
  token,
});
/**
 * Confirms the mail address. Creates the contact and the other people with the
 * status for guests and submits the registration, which gets places or waits
 * like any other. Known people are never matched; the staff sees a hint.
 *
 * The link is the credential. Errors: as for the preview, `invalid` if the
 * offer is no longer public or its form no longer fits the details, `conflict`
 * if the same name already takes part with this mail address. Repeating the
 * call changes nothing. One write transaction with the people, memberships,
 * outbox events and mails.
 */
export const registrationsConfirmGuestCommand = z.object({
  name: z.literal("registrations.confirm-guest.v1"),
  token,
});
export const guestCancellation = z.object({ token, registrationId: id });
/**
 * Cancels one registration of the link, with the effects of
 * `registrations.cancel.v1`. The link is the credential. Errors: as for the
 * preview, `not_found` for a registration of another link, `invalid` after the
 * deadline, `conflict` for a rejected one. One write transaction.
 */
export const registrationsCancelGuestCommand = z.object({
  name: z.literal("registrations.cancel-guest.v1"),
  ...guestCancellation.shape,
});

export type GuestDetails = z.infer<typeof guestDetails>;
export type GuestRegistration = z.infer<typeof guestRegistration>;
export type RegistrationsRequestGuestCommand = z.infer<
  typeof registrationsRequestGuestCommand
>;
export type RegistrationsPreviewGuestQuery = z.infer<
  typeof registrationsPreviewGuestQuery
>;
export type RegistrationsConfirmGuestCommand = z.infer<
  typeof registrationsConfirmGuestCommand
>;
export type RegistrationsCancelGuestCommand = z.infer<
  typeof registrationsCancelGuestCommand
>;
