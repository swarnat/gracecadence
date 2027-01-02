import { z } from "zod";
import { groupPurpose } from "./groups.js";
import { imageSize } from "./images.js";
import { personLabel } from "./people.js";
import { id, name, previewLimit, revision } from "./scalars.js";

/** Describes the title image to people who cannot see it. */
const alt = z.string().trim().min(1).max(300);
const text = z.string().trim();

export const groupPublicationInput = z.object({
  revision,
  /** Always false for an offer, which has a publication of its own. */
  published: z.boolean(),
  description: text.max(4000),
  /** For example "dienstags um 19 Uhr"; single meetings stay internal. */
  meetingTimes: text.max(300),
  image: z.object({ id, alt }).nullable(),
  contact: z
    .object({
      personId: id,
      /** Whether everybody may read the name. */
      nameVisible: z.boolean(),
    })
    .nullable(),
});

/** An image with the size it needs on a page. */
const sizedImage = z.object({
  id,
  alt,
  width: z.number().int(),
  height: z.number().int(),
});
export const groupPublication = groupPublicationInput.extend({
  image: sizedImage.nullable(),
  contact: z
    .object({
      person: personLabel,
      nameVisible: z.boolean(),
      /** Without an account, requests go to whoever the rules name. */
      reachable: z.boolean(),
    })
    .nullable(),
});

/**
 * Changes what the public sees of a group: its text, title image and contact.
 * For a group with registrations only the image and the contact, because the
 * offer itself has a text and a publication.
 *
 * Rights: `public.publish` for the group, or `registration.publish` for an
 * offer. Errors: `invalid` for user groups, groups that are not active, images
 * of other groups and a contact without an account or whom the actor may not
 * see, `conflict` for an outdated revision. One transaction.
 */
export const groupsUpdatePublicationCommand = z.object({
  name: z.literal("groups.update-publication.v1"),
  groupId: id,
  input: groupPublicationInput,
});
/** Rights as for the change. `not_found` for an unknown group. */
export const groupsGetPublicationQuery = z.object({
  name: z.literal("groups.get-publication.v1"),
  groupId: id,
});

/** What everybody sees of a group or an offer in addition to its text. */
export const publicProfile = z.object({
  campus: z.object({ id, name: z.string() }).nullable(),
  image: sizedImage.nullable(),
  /** Whom to ask; the name only if it was released. */
  contact: z.object({ groupId: id, name: z.string().nullable() }).nullable(),
});
/** The only fields of a group that anybody can see. */
export const publicGroup = publicProfile.extend({
  id,
  name,
  type: name,
  description: z.string(),
  meetingTimes: z.string(),
});

export const publicGroupFilter = z.object({ limit: previewLimit });
/** Published groups by name. No rights needed, limited per client address. */
export const groupsListPublicQuery = z.object({
  name: z.literal("groups.list-public.v1"),
  filter: publicGroupFilter,
});
/** One of them; unknown and internal groups both answer `not_found`. */
export const groupsGetPublicQuery = z.object({
  name: z.literal("groups.get-public.v1"),
  groupId: id,
});
/**
 * The title image of a published group or offer. All other images answer
 * `not_found`. No rights needed, limited per client address.
 */
export const groupsReadPublicImageQuery = z.object({
  name: z.literal("groups.read-public-image.v1"),
  imageId: id,
  size: imageSize,
});

/** Groups with registrations are published through their offer. */
export const isOfferGroup = ({
  purpose,
}: {
  purpose: z.infer<typeof groupPurpose>;
}) => purpose === "OFFER";

export type GroupPublicationInput = z.infer<typeof groupPublicationInput>;
export type GroupPublication = z.infer<typeof groupPublication>;
export type PublicProfile = z.infer<typeof publicProfile>;
export type PublicGroup = z.infer<typeof publicGroup>;
export type GroupsUpdatePublicationCommand = z.infer<
  typeof groupsUpdatePublicationCommand
>;
export type GroupsGetPublicationQuery = z.infer<
  typeof groupsGetPublicationQuery
>;
export type GroupsListPublicQuery = z.infer<typeof groupsListPublicQuery>;
export type GroupsGetPublicQuery = z.infer<typeof groupsGetPublicQuery>;
export type GroupsReadPublicImageQuery = z.infer<
  typeof groupsReadPublicImageQuery
>;
