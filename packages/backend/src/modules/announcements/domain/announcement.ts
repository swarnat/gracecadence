import {
  imageMediaType,
  imageSize,
  parishDay,
  UseCaseError,
} from "@gemeinde/foundation";

/** Enough for phone cameras; larger pictures would exhaust the video encoder. */
const pixelLimit = 64_000_000;
const bytesPerMebibyte = 1024 * 1024;

/** The first day whose announcements still exist: today in the parish. */
export function firstKeptDay(now: Date) {
  return parishDay(now);
}

/** An image may be uploaded for today, its last day, or any later day. */
export function assertDeletionDay(deleteOn: string, now: Date) {
  if (deleteOn < firstKeptDay(now))
    throw UseCaseError.invalid(
      "Das Löschdatum darf nicht in der Vergangenheit liegen.",
    );
}

/** Returns the media type of an acceptable JPG or PNG. */
export function validateAnnouncementImage(content: Uint8Array, limit: number) {
  if (content.length > limit)
    throw new UseCaseError(
      "too_large",
      `Ein Bild darf höchstens ${limit / bytesPerMebibyte} MiB groß sein.`,
    );
  const mediaType = imageMediaType(content);
  const size = mediaType && imageSize(content, mediaType);
  if (!size || !size.width || !size.height)
    throw UseCaseError.invalid(
      "Bitte lade ein Bild im JPG- oder PNG-Format hoch.",
    );
  if (size.width * size.height > pixelLimit)
    throw UseCaseError.invalid(
      `Ein Bild darf höchstens ${pixelLimit / 1_000_000} Megapixel haben.`,
    );
  return mediaType;
}
