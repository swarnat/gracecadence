import { z } from "zod";
import { announcementItem } from "./announcements.js";
import { publicEvent } from "./event-publication.js";
import { id, instant, name } from "./scalars.js";

/** How many days a screen looks ahead, today included. */
export const screenDaysRange = { min: 1, max: 60 } as const;
export const screenDaysDefault = 7;

export const screenInput = z.object({
  name,
  /** Null shows the events of all campuses. */
  campusId: id.nullable(),
  days: z.number().int().min(screenDaysRange.min).max(screenDaysRange.max),
  /** Alternates between the events and the images of the announcements. */
  announcements: z.boolean(),
});
export const screen = screenInput.extend({
  id,
  campus: z.object({ name: z.string() }).nullable(),
  createdAt: instant,
});
/** The secret of the link; it is stored only as a digest and never shown again. */
const token = z.string().min(1).max(100);
export const screenIssued = z.object({ screen, token });

/**
 * Sets up a screen for the foyer and issues its link.
 *
 * Rights: `public.publish` for the campus, or everywhere for all campuses,
 * and `announcement.manage` to show announcements. Errors: `not_found` for an
 * unknown or archived campus. One transaction.
 */
export const screensCreateCommand = z.object({
  name: z.literal("screens.create.v1"),
  input: screenInput,
});
/**
 * Changes what the screen shows; its link stays. Needs the rights for the old
 * and the new campus, and `announcement.manage` only to switch announcements
 * on. Errors: `not_found` for unknown and revoked screens. One transaction.
 */
export const screensUpdateCommand = z.object({
  name: z.literal("screens.update.v1"),
  screenId: id,
  input: screenInput,
});
/** Ends the link for good. Rights and errors as for changing the screen. */
export const screensRevokeCommand = z.object({
  name: z.literal("screens.revoke.v1"),
  screenId: id,
});
/** Lists the screens with a valid link that the actor may change. */
export const screensListQuery = z.object({
  name: z.literal("screens.list.v1"),
});

export const screenLink = z.object({ token });
/** What the screen shows at the moment. */
export const screenView = z.object({
  /** Published events of the period that are not over yet. */
  events: publicEvent.array(),
  /**
   * Announcements in their order; each image is loaded by its own. The last
   * day lets the screen drop an image without a network too.
   */
  announcements: announcementItem.pick({ id: true, deleteOn: true }).array(),
});
/** The link is the right. Errors: `not_found` if it was revoked. */
export const screensViewQuery = z.object({
  name: z.literal("screens.view.v1"),
  ...screenLink.shape,
});
export const screenImageInput = screenLink.extend({ announcementId: id });
/** One announcement of a screen that shows them; otherwise `not_found`. */
export const screensReadImageQuery = z.object({
  name: z.literal("screens.read-image.v1"),
  ...screenImageInput.shape,
});

export type ScreenInput = z.infer<typeof screenInput>;
export type Screen = z.infer<typeof screen>;
export type ScreenIssued = z.infer<typeof screenIssued>;
export type ScreenView = z.infer<typeof screenView>;
export type ScreensCreateCommand = z.infer<typeof screensCreateCommand>;
export type ScreensUpdateCommand = z.infer<typeof screensUpdateCommand>;
export type ScreensRevokeCommand = z.infer<typeof screensRevokeCommand>;
export type ScreensListQuery = z.infer<typeof screensListQuery>;
export type ScreensViewQuery = z.infer<typeof screensViewQuery>;
export type ScreensReadImageQuery = z.infer<typeof screensReadImageQuery>;
