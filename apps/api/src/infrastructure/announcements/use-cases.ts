import {
  announcementActor,
  announcementSlides,
  deleteAnnouncement,
  deleteExpiredAnnouncements,
  listAnnouncements,
  previewAnnouncement,
  renderAnnouncementVideo,
  uploadAnnouncement,
  type AnnouncementReads,
  type AnnouncementTransaction,
} from "@gemeinde/backend/announcements";
import type {
  AnnouncementsDeleteCommand,
  AnnouncementsListQuery,
  AnnouncementsPreviewImageQuery,
  AnnouncementsRenderVideoCommand,
  AnnouncementsUploadCommand,
} from "@gemeinde/contracts/announcements";
import { systemClock } from "@gemeinde/foundation";
import { Logger } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { Mail } from "../../mail";
import { dateLabel, dateObject } from "../../primitives";
import type { WriteDeps } from "../write-transaction";
import { createVideoRenderer } from "./video";
import { announcementsWrite } from "./write";

const itemSelect = {
  id: true,
  fileName: true,
  deleteOn: true,
} satisfies Prisma.AnnouncementSelect;

function item({
  deleteOn,
  ...announcement
}: Prisma.AnnouncementGetPayload<{ select: typeof itemSelect }>) {
  return { ...announcement, deleteOn: dateLabel(deleteOn) };
}

const keptSince = (firstDay: string) => ({
  deleteOn: { gte: dateObject(firstDay) },
});

function reads(db: Database): AnnouncementReads {
  const { announcement } = db.readClient("announcements");
  return {
    ...systemClock,
    async list(firstDay) {
      const rows = await announcement.findMany({
        where: keptSince(firstDay),
        select: itemSelect,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      return rows.map(item);
    },
    image: (id, firstDay) =>
      announcement.findFirst({
        where: { id, ...keptSince(firstDay) },
        select: { content: true, mediaType: true },
      }),
  };
}

function store(tx: Prisma.TransactionClient): AnnouncementTransaction {
  const remove = (id: string) =>
    tx.announcement.delete({ where: { id }, select: { id: true } });
  return {
    async create({ deleteOn, content, ...data }) {
      return item(
        await tx.announcement.create({
          data: {
            ...data,
            deleteOn: dateObject(deleteOn),
            content: Buffer.from(content),
          },
          select: itemSelect,
        }),
      );
    },
    async delete(id) {
      const found = await tx.announcement.findUnique({
        where: { id },
        select: { id: true },
      });
      if (found) await remove(id);
      return !!found;
    },
    async deleteBefore(firstDay) {
      const expired = await tx.announcement.findMany({
        where: { deleteOn: { lt: dateObject(firstDay) } },
        select: { id: true },
      });
      for (const { id } of expired) await remove(id);
    },
  };
}

export function createAnnouncementUseCases(
  db: Database,
  auth: Auth,
  access: Access,
) {
  const deps: WriteDeps = { db, auth, access };
  const capabilities = (actor: Actor) => announcementActor(principal(actor));
  const read = reads(db);
  const render = createVideoRenderer();
  const writes = (actor: Actor) => ({
    ...systemClock,
    inTransaction: <T>(work: (tx: AnnouncementTransaction) => Promise<T>) =>
      announcementsWrite(deps, actor, (tx) => work(store(tx))),
  });
  return {
    upload: (actor: Actor, command: AnnouncementsUploadCommand) =>
      uploadAnnouncement(capabilities(actor), command, writes(actor)),
    delete: (actor: Actor, command: AnnouncementsDeleteCommand) =>
      deleteAnnouncement(capabilities(actor), command, writes(actor)),
    renderVideo: (actor: Actor, command: AnnouncementsRenderVideoCommand) =>
      renderAnnouncementVideo(capabilities(actor), command, {
        ...read,
        render,
      }),
    list: (actor: Actor, query: AnnouncementsListQuery) =>
      listAnnouncements(capabilities(actor), query, read),
    previewImage: (actor: Actor, query: AnnouncementsPreviewImageQuery) =>
      previewAnnouncement(capabilities(actor), query, read),
  };
}
/** What the screens in the foyer show of the announcements. */
export const createAnnouncementSlides = (db: Database) =>
  announcementSlides(reads(db));

export type AnnouncementUseCases = ReturnType<
  typeof createAnnouncementUseCases
>;

/**
 * Deletes expired images at startup and once a day. It also runs while the
 * announcements are switched off, because the deletion was promised.
 */
export function announcementCleanup(db: Database, mail: Mail) {
  const logger = new Logger("Announcements");
  const clean = () =>
    deleteExpiredAnnouncements({
      ...systemClock,
      inTransaction: (work) =>
        db.writeOwned("announcements", null, (tx) => work(store(tx))),
    });
  return {
    async onApplicationBootstrap() {
      await mail.dailyAnnouncementCleanup(clean);
      await clean().catch((error: unknown) => {
        logger.error({
          message: "Abgelaufene Abkündigungen konnten nicht gelöscht werden.",
          error: error instanceof Error ? error.name : "Unknown",
        });
      });
    },
  };
}
