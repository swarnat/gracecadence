import {
  announcementImageLimit,
  announcementsDeleteCommand,
  announcementsListQuery,
  announcementsPreviewImageQuery,
  announcementsRenderVideoCommand,
  announcementsUploadCommand,
  type AnnouncementItem,
  type AnnouncementsDeleteCommand,
  type AnnouncementsListQuery,
  type AnnouncementsPreviewImageQuery,
  type AnnouncementsRenderVideoCommand,
  type AnnouncementsUploadCommand,
} from "@gemeinde/contracts/announcements";
import {
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  type Clock,
  type ImageMediaType,
} from "@gemeinde/foundation";
import {
  assertDeletionDay,
  firstKeptDay,
  validateAnnouncementImage,
} from "../domain/announcement.js";
import type { AnnouncementActor } from "./capabilities.js";

type AnnouncementImage = {
  content: Uint8Array<ArrayBuffer>;
  mediaType: string;
};
type NewAnnouncement = {
  fileName: string;
  deleteOn: string;
  mediaType: ImageMediaType;
  size: number;
  content: Uint8Array;
};

/** Reads never return images whose last day has passed. */
export interface AnnouncementReads extends Clock {
  /** Images kept since `firstDay`, in upload order. */
  list(firstDay: string): Promise<AnnouncementItem[]>;
  image(id: string, firstDay: string): Promise<AnnouncementImage | null>;
}
export interface AnnouncementTransaction {
  create(announcement: NewAnnouncement): Promise<AnnouncementItem>;
  /** Returns whether the image existed. */
  delete(id: string): Promise<boolean>;
  /** Deletes every image whose last day lies before `firstDay`. */
  deleteBefore(firstDay: string): Promise<void>;
}
interface AnnouncementWrites extends Clock {
  inTransaction<T>(
    work: (tx: AnnouncementTransaction) => Promise<T>,
  ): Promise<T>;
}
export type AnnouncementSlide = {
  fileName: string;
  /** Loads the image when its turn comes, so only one is held in memory. */
  load(): Promise<Uint8Array>;
};
interface AnnouncementVideoPort extends AnnouncementReads {
  render(
    slides: AnnouncementSlide[],
    secondsPerSlide: number,
  ): Promise<Uint8Array<ArrayBuffer>>;
}

export async function uploadAnnouncement(
  actor: AnnouncementActor,
  command: AnnouncementsUploadCommand,
  port: AnnouncementWrites,
) {
  assertWritable(actor);
  requireAllowed(actor.canManage);
  const { fileName, input, content } = parseInput(
    announcementsUploadCommand,
    command,
  );
  assertDeletionDay(input.deleteOn, port.now());
  const mediaType = validateAnnouncementImage(content, announcementImageLimit);
  return port.inTransaction((tx) =>
    tx.create({
      fileName,
      deleteOn: input.deleteOn,
      mediaType,
      size: content.length,
      content,
    }),
  );
}

export async function deleteAnnouncement(
  actor: AnnouncementActor,
  command: AnnouncementsDeleteCommand,
  port: AnnouncementWrites,
) {
  assertWritable(actor);
  requireAllowed(actor.canManage);
  const { announcementId } = parseInput(announcementsDeleteCommand, command);
  await port.inTransaction(async (tx) => {
    requireFound((await tx.delete(announcementId)) || null);
  });
  return { ok: true } as const;
}

/** Deletes all images whose last day has passed; runs without an actor. */
export function deleteExpiredAnnouncements(port: AnnouncementWrites) {
  return port.inTransaction((tx) => tx.deleteBefore(firstKeptDay(port.now())));
}

export async function listAnnouncements(
  actor: AnnouncementActor,
  query: AnnouncementsListQuery,
  port: AnnouncementReads,
) {
  requireAllowed(actor.canRead);
  parseInput(announcementsListQuery, query);
  return port.list(firstKeptDay(port.now()));
}

export async function previewAnnouncement(
  actor: AnnouncementActor,
  query: AnnouncementsPreviewImageQuery,
  port: AnnouncementReads,
) {
  requireAllowed(actor.canRead);
  const { announcementId } = parseInput(announcementsPreviewImageQuery, query);
  return requireFound(
    await port.image(announcementId, firstKeptDay(port.now())),
  );
}

/** The images for a screen in the foyer, whose link replaces the rights. */
export const announcementSlides = (port: AnnouncementReads) => ({
  list: async () =>
    (await port.list(firstKeptDay(port.now()))).map(({ id, deleteOn }) => ({
      id,
      deleteOn,
    })),
  image: (id: string) => port.image(id, firstKeptDay(port.now())),
});

const imageGone =
  "Mindestens eine ausgewählte Abkündigung wurde inzwischen gelöscht. Lade die Seite neu.";

export async function renderAnnouncementVideo(
  actor: AnnouncementActor,
  command: AnnouncementsRenderVideoCommand,
  port: AnnouncementVideoPort,
) {
  assertWritable(actor);
  requireAllowed(actor.canDownload);
  const { input } = parseInput(announcementsRenderVideoCommand, command);
  const firstDay = firstKeptDay(port.now());
  const chosen = new Set(input.announcementIds);
  const slides = (await port.list(firstDay)).filter(({ id }) => chosen.has(id));
  requireFound(slides.length === chosen.size || null, imageGone);
  return port.render(
    slides.map(({ id, fileName }) => ({
      fileName,
      load: async () =>
        requireFound(await port.image(id, firstDay), imageGone).content,
    })),
    input.secondsPerSlide,
  );
}
