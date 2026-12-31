import { z } from "zod";
import { isEmptyRichText, richText } from "./rich-text.js";
import {
  archiveDate,
  archived,
  email,
  id,
  instant,
  name,
  revision,
  token,
} from "./scalars.js";

const named = z.object({ id, name });
const description = z.string().trim().max(1000);

export const newsletterInput = z.object({
  name,
  description,
  /** Its image folder serves the issues; null for the whole parish. */
  groupId: id.nullable(),
  /** Whether people without an account may subscribe. */
  isPublic: z.boolean(),
});
export const newsletterUpdateInput = newsletterInput.extend({ revision });
export const newsletterArchiveInput = archived.extend({ revision });
export const newsletter = newsletterInput.extend({
  id,
  revision,
  archivedAt: archiveDate,
  group: named.nullable(),
  subscribers: z.object({
    /** People with a profile. */
    people: z.number().int(),
    /** Confirmed addresses of everybody else. */
    guests: z.number().int(),
  }),
});
export const newsletterList = z.object({
  newsletters: newsletter.array(),
  /** Groups that the actor may be responsible with. */
  groups: named.array(),
  /** Whether the actor may open one for the whole parish. */
  parish: z.boolean(),
});

export const newsletterIssueInput = z.object({
  subject: name,
  /** Its images come from the image folder of the group. */
  text: richText.refine(
    (text) => !isEmptyRichText(text),
    "Schreibe einen Text oder füge ein Bild ein.",
  ),
});
export const newsletterIssueUpdateInput = newsletterIssueInput.extend({
  revision,
});
export const newsletterIssueSendInput = z.object({ revision });
export const newsletterIssueState = z.enum(["DRAFT", "SENDING", "SENT"]);
const issueSummary = z.object({
  id,
  subject: name,
  state: newsletterIssueState,
  revision,
  updatedAt: instant,
  sentAt: archiveDate,
  /** Mails handed over so far. */
  recipients: z.number().int(),
});
export const newsletterIssue = issueSummary.extend({ text: richText });
export const newsletterIssuesFilter = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export const newsletterIssueList = z.object({
  issues: issueSummary.array(),
  hasMore: z.boolean(),
});

/** A newsletter as readers see it. */
export const ownNewsletter = named.extend({
  description: z.string(),
  subscribed: z.boolean(),
});
export const publicNewsletters = z.object({
  parish: z.string(),
  newsletters: named.extend({ description: z.string() }).array(),
});
export const newsletterSubscribeInput = z.object({
  newsletterId: id,
  email,
  consent: z.literal(true, "Bitte stimme der Verarbeitung zu."),
  /** Hidden from people. A request that fills it in is dropped. */
  website: z.string().max(1000),
});
export const newsletterAddressInput = z.object({ email });
export const newsletterTokenInput = z.object({ token });
export const newsletterSubscription = z.object({
  newsletter: name,
  confirmed: z.boolean(),
});
export const newsletterImageParams = z.object({ id, imageId: id });

/** Days until a request that nobody confirmed is deleted. */
export const newsletterConfirmDays = 7;

/**
 * Opens a newsletter. Needs `newsletter.manage` for the group, or globally
 * without one. Errors: `not_found` for a group outside of the right and for
 * user groups, `invalid` for ended ones, `forbidden` without a group. One transaction.
 */
export const newslettersCreateCommand = z.object({
  name: z.literal("newsletters.create.v1"),
  input: newsletterInput,
});
/**
 * Changes a newsletter. Needs `newsletter.manage` for the old and the new
 * group. Errors as for creating, `invalid` for another group while there are
 * issues, because their images belong to the group, and `conflict` for an
 * outdated revision. Without `isPublic` the present subscriptions stay. One
 * transaction.
 */
export const newslettersUpdateCommand = z.object({
  name: z.literal("newsletters.update.v1"),
  newsletterId: id,
  input: newsletterUpdateInput,
});
/**
 * Ends a newsletter or takes it up again. Nobody can subscribe to an ended
 * one, and an issue on its way ends for good. Whoever is subscribed stays so
 * and can still end it. Rights
 * and errors as for the change. One transaction.
 */
export const newslettersArchiveCommand = z.object({
  name: z.literal("newsletters.archive.v1"),
  newsletterId: id,
  input: newsletterArchiveInput,
});
/**
 * Ends every subscription of a mail address to a newsletter, for people who
 * ask the office. Needs `newsletter.manage` for it. Answers the same whether
 * the address was known. Errors: `not_found`. One transaction.
 */
export const newslettersRemoveAddressCommand = z.object({
  name: z.literal("newsletters.remove-address.v1"),
  newsletterId: id,
  input: newsletterAddressInput,
});
/**
 * Writes a draft. Needs `newsletter.manage`. Errors: `not_found`, `invalid`
 * for images outside the folder of the group, `conflict` for an ended
 * newsletter. One transaction.
 */
export const newsletterIssuesCreateCommand = z.object({
  name: z.literal("newsletter-issues.create.v1"),
  newsletterId: id,
  input: newsletterIssueInput,
});
/**
 * Changes a draft. Rights and errors as for creating, and `conflict` for an
 * outdated revision or an issue that was sent. One transaction.
 */
export const newsletterIssuesUpdateCommand = z.object({
  name: z.literal("newsletter-issues.update.v1"),
  issueId: id,
  input: newsletterIssueUpdateInput,
});
/**
 * Deletes an issue for good. Its images are then missing in the mails. Needs
 * `newsletter.manage`. Errors: `not_found`, `conflict` while it goes out.
 * One transaction.
 */
export const newsletterIssuesDeleteCommand = z.object({
  name: z.literal("newsletter-issues.delete.v1"),
  issueId: id,
});
/**
 * Mails a draft to the actor alone. Needs `newsletter.manage`. Errors:
 * `not_found`, `invalid` without a mail address. One transaction.
 */
export const newsletterIssuesTestCommand = z.object({
  name: z.literal("newsletter-issues.send-test.v1"),
  issueId: id,
});
/**
 * Sends an issue to everybody who is subscribed at this moment. Jobs hand
 * over a limited number of mails per minute; an interrupted one goes on where
 * it stopped, and every address gets one mail. Whoever unsubscribes in the
 * meantime gets none. Needs `newsletter.manage`. Errors: `not_found`,
 * `conflict` for an outdated revision, an issue that was sent and an ended
 * newsletter, `invalid` without subscribers. One transaction.
 */
export const newsletterIssuesSendCommand = z.object({
  name: z.literal("newsletter-issues.send.v1"),
  issueId: id,
  input: newsletterIssueSendInput,
});

/**
 * Subscribes the actor, whose address was confirmed with the account.
 * Errors: `not_found` for an ended newsletter, `invalid` without a mail
 * address. Memberships stay as they are. One transaction.
 */
export const newslettersSubscribeCommand = z.object({
  name: z.literal("newsletters.subscribe.v1"),
  newsletterId: id,
});
/**
 * Ends what brings the newsletter to the address of the actor, also what they
 * ordered as a guest, and nothing else. One transaction.
 */
export const newslettersUnsubscribeCommand = z.object({
  name: z.literal("newsletters.unsubscribe.v1"),
  newsletterId: id,
});
/**
 * Asks for a subscription without an account; a mailed link confirms it.
 * Limited per client and per address. Errors: `not_found` for newsletters
 * that are not public. The answer does not tell whether the address is
 * known. One transaction with the mail.
 */
export const newslettersRequestCommand = z.object({
  name: z.literal("newsletters.request-subscription.v1"),
  input: newsletterSubscribeInput,
});
/**
 * Confirms the subscription of a mailed link. Errors: `not_found`, also once
 * the newsletter ended or is no longer public.
 */
export const newslettersConfirmCommand = z.object({
  name: z.literal("newsletters.confirm-subscription.v1"),
  input: newsletterTokenInput,
});
/**
 * Ends the subscription of a mailed link and others of the same newsletter to
 * that address, without sign-in, also with one
 * click from the mail program (RFC 8058). Repeating it changes nothing, so an
 * unknown link is no error. Limited per client.
 */
export const newslettersEndCommand = z.object({
  name: z.literal("newsletters.end-subscription.v1"),
  input: newsletterTokenInput,
});
/** Moves the subscriptions of a merged person; part of the merge. */
export const transferNewslettersCommand = z.object({
  name: z.literal("newsletters.transfer-person.v1"),
  fromPersonId: id,
  toPersonId: id,
});

/** The newsletters that the actor manages. Needs `newsletter.manage`. */
export const newslettersListQuery = z.object({
  name: z.literal("newsletters.list.v1"),
});
/** Issues of a newsletter, the latest first. Errors: `not_found`. */
export const newsletterIssuesListQuery = z.object({
  name: z.literal("newsletter-issues.list.v1"),
  newsletterId: id,
  filter: newsletterIssuesFilter,
});
/** An issue with its text. Errors: `not_found`. */
export const newsletterIssuesGetQuery = z.object({
  name: z.literal("newsletter-issues.get.v1"),
  issueId: id,
});
/** What the actor can subscribe to, and whether they did. */
export const newslettersListOwnQuery = z.object({
  name: z.literal("newsletters.list-own.v1"),
});
/** Newsletters for people without an account. Without sign-in, limited. */
export const newslettersListPublicQuery = z.object({
  name: z.literal("newsletters.list-public.v1"),
});
/** What a mailed link is about. Limited. Errors: `not_found`. */
export const newslettersPreviewLinkQuery = z.object({
  name: z.literal("newsletters.preview-link.v1"),
  input: newsletterTokenInput,
});
/**
 * An image of an issue that was sent or is on its way, for mail programs.
 * Limited. Errors: `not_found`.
 */
export const newslettersReadImageQuery = z.object({
  name: z.literal("newsletters.read-image.v1"),
  issueId: id,
  imageId: id,
});

export type Newsletter = z.infer<typeof newsletter>;
export type NewsletterInput = z.infer<typeof newsletterInput>;
export type NewsletterList = z.infer<typeof newsletterList>;
export type NewsletterIssue = z.infer<typeof newsletterIssue>;
export type NewsletterIssueInput = z.infer<typeof newsletterIssueInput>;
export type NewsletterIssueList = z.infer<typeof newsletterIssueList>;
export type OwnNewsletter = z.infer<typeof ownNewsletter>;
export type PublicNewsletters = z.infer<typeof publicNewsletters>;
export type NewsletterSubscription = z.infer<typeof newsletterSubscription>;
export type NewslettersCreateCommand = z.infer<typeof newslettersCreateCommand>;
export type NewslettersUpdateCommand = z.infer<typeof newslettersUpdateCommand>;
export type NewslettersArchiveCommand = z.infer<
  typeof newslettersArchiveCommand
>;
export type NewslettersRemoveAddressCommand = z.infer<
  typeof newslettersRemoveAddressCommand
>;
export type NewsletterIssuesCreateCommand = z.infer<
  typeof newsletterIssuesCreateCommand
>;
export type NewsletterIssuesUpdateCommand = z.infer<
  typeof newsletterIssuesUpdateCommand
>;
export type NewsletterIssuesDeleteCommand = z.infer<
  typeof newsletterIssuesDeleteCommand
>;
export type NewsletterIssuesTestCommand = z.infer<
  typeof newsletterIssuesTestCommand
>;
export type NewsletterIssuesSendCommand = z.infer<
  typeof newsletterIssuesSendCommand
>;
export type NewslettersSubscribeCommand = z.infer<
  typeof newslettersSubscribeCommand
>;
export type NewslettersUnsubscribeCommand = z.infer<
  typeof newslettersUnsubscribeCommand
>;
export type NewslettersRequestCommand = z.infer<
  typeof newslettersRequestCommand
>;
export type NewslettersConfirmCommand = z.infer<
  typeof newslettersConfirmCommand
>;
export type NewslettersEndCommand = z.infer<typeof newslettersEndCommand>;
export type TransferNewslettersCommand = z.infer<
  typeof transferNewslettersCommand
>;
export type NewsletterIssuesListQuery = z.infer<
  typeof newsletterIssuesListQuery
>;
export type NewsletterIssuesGetQuery = z.infer<typeof newsletterIssuesGetQuery>;
export type NewslettersPreviewLinkQuery = z.infer<
  typeof newslettersPreviewLinkQuery
>;
export type NewslettersReadImageQuery = z.infer<
  typeof newslettersReadImageQuery
>;
