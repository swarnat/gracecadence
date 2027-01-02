import {
  announcementsDeleteCommand,
  announcementsListQuery,
  announcementsPreviewImageQuery,
  announcementsRenderVideoCommand,
  announcementsUploadCommand,
} from "@gemeinde/contracts/announcements";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  announcementCleanup,
  createAnnouncementSlides,
  createAnnouncementUseCases,
  type AnnouncementUseCases,
} from "../infrastructure/announcements/use-cases";
import { Mail } from "../mail";
import { ANNOUNCEMENT_SLIDES } from "./tokens";

const ANNOUNCEMENT_USE_CASES = Symbol("announcement use cases");
const ANNOUNCEMENT_CLEANUP = Symbol("announcement cleanup");
export const ANNOUNCEMENT_OPERATIONS = Symbol("announcement operations");

function announcementOperations(announcements: AnnouncementUseCases) {
  return {
    commands: [
      operation(announcementsUploadCommand, announcements.upload),
      operation(announcementsDeleteCommand, announcements.delete),
      operation(announcementsRenderVideoCommand, announcements.renderVideo),
    ],
    queries: [
      operation(announcementsListQuery, announcements.list),
      operation(announcementsPreviewImageQuery, announcements.previewImage),
    ],
  };
}
export type AnnouncementOperations = ReturnType<typeof announcementOperations>;

export const announcementProviders: Provider[] = [
  {
    provide: ANNOUNCEMENT_SLIDES,
    inject: [Database],
    useFactory: createAnnouncementSlides,
  },
  {
    provide: ANNOUNCEMENT_USE_CASES,
    inject: [Database, Auth, Access],
    useFactory: createAnnouncementUseCases,
  },
  {
    provide: ANNOUNCEMENT_CLEANUP,
    inject: [Database, Mail],
    useFactory: announcementCleanup,
  },
  {
    provide: ANNOUNCEMENT_OPERATIONS,
    inject: [ANNOUNCEMENT_USE_CASES],
    useFactory: announcementOperations,
  },
];
