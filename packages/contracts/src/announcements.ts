import { z } from "zod";
import { date, id } from "./scalars.js";

/** Largest accepted image of an announcement in bytes. */
export const announcementImageLimit = 10 * 1024 * 1024;
/** Most images one video may contain. */
export const announcementSlideLimit = 50;
export const secondsPerSlideDefault = 10;
export const secondsPerSlideRange = { min: 1, max: 120 } as const;

const fileName = z.string().trim().min(1).max(255);

export const announcementInput = z.object({ deleteOn: date });
/**
 * An uploaded image. `deleteOn` is the last day it exists; it is deleted for
 * good when the following day begins in the parish time zone.
 */
export const announcementItem = z.object({ id, fileName, deleteOn: date });
export const announcementVideoInput = z.object({
  announcementIds: z
    .array(id)
    .min(1, "Wähle mindestens eine Abkündigung aus.")
    .max(
      announcementSlideLimit,
      `Ein Video darf höchstens ${announcementSlideLimit} Abkündigungen enthalten.`,
    )
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Eine Abkündigung ist mehrfach ausgewählt.",
    ),
  secondsPerSlide: z
    .number()
    .int()
    .min(secondsPerSlideRange.min)
    .max(secondsPerSlideRange.max),
});

/**
 * Stores one JPG or PNG with its last day.
 *
 * Right: `announcement.manage`. Errors: `invalid` for another format, too many
 * pixels or a day before today, `too_large` above the byte limit. One write
 * transaction.
 */
export const announcementsUploadCommand = z.object({
  name: z.literal("announcements.upload.v1"),
  fileName,
  input: announcementInput,
  content: z.instanceof(Uint8Array),
});
/**
 * Deletes an image for good; only its metadata stays in the audit log.
 *
 * Right: `announcement.manage`. Errors: `not_found`. One write transaction.
 */
export const announcementsDeleteCommand = z.object({
  name: z.literal("announcements.delete.v1"),
  announcementId: id,
});
/**
 * Renders the chosen images as an MP4 in list order. Nothing is stored.
 *
 * Right: `announcement.download`. Errors: `not_found` if an image is gone,
 * `invalid` for an unreadable image, `conflict` while another video is being
 * rendered or if ffmpeg is missing. No transaction.
 */
export const announcementsRenderVideoCommand = z.object({
  name: z.literal("announcements.render-video.v1"),
  input: announcementVideoInput,
});
/** Lists the images in upload order. Right: either announcement right. */
export const announcementsListQuery = z.object({
  name: z.literal("announcements.list.v1"),
});
/** Returns one image. Right: either announcement right. Errors: `not_found`. */
export const announcementsPreviewImageQuery = z.object({
  name: z.literal("announcements.preview-image.v1"),
  announcementId: id,
});

export type AnnouncementItem = z.infer<typeof announcementItem>;
export type AnnouncementsUploadCommand = z.infer<
  typeof announcementsUploadCommand
>;
export type AnnouncementsDeleteCommand = z.infer<
  typeof announcementsDeleteCommand
>;
export type AnnouncementsRenderVideoCommand = z.infer<
  typeof announcementsRenderVideoCommand
>;
export type AnnouncementsListQuery = z.infer<typeof announcementsListQuery>;
export type AnnouncementsPreviewImageQuery = z.infer<
  typeof announcementsPreviewImageQuery
>;
