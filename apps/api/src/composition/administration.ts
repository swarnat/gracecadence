import {
  pluginCommand,
  auditListRecentQuery,
  campusesArchiveCommand,
  campusesCreateCommand,
  campusesRenameCommand,
  campusesRestoreCommand,
  directoryListForManagementQuery,
  directoryListVisibleQuery,
  personStatusesArchiveCommand,
  personStatusesCreateCommand,
  personStatusesRenameCommand,
  personStatusesRestoreCommand,
  updateParishSettingsCommand,
} from "@gemeinde/contracts/administration";
import {
  embedOriginsAddCommand,
  embedOriginsListQuery,
  embedOriginsRemoveCommand,
} from "@gemeinde/contracts/embedding";
import type { Provider } from "@nestjs/common";
import { pluginHandler, settingsGuard } from "../infrastructure/plugins/store";
import { Access } from "../access";
import {
  createPublicFrame,
  type PublicAreas,
} from "../infrastructure/administration/public-frame";
import { limited, rateLimits, type PublicContext } from "../rate-limits";
import {
  publicPagesGetFrameQuery,
  type PublicFrame,
  type PublicPagesGetFrameQuery,
} from "@gemeinde/contracts/public-pages";
import { PUBLIC_AREAS } from "./tokens";
import { AUDIT_READS, type AuditReads } from "../audit-reads";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createAdministrationUseCases,
  type AdministrationUseCases,
} from "../infrastructure/administration/use-cases";
import { createEmbedOrigins } from "../infrastructure/administration/embedding";
import { createGuestStatus } from "../infrastructure/administration/guest-status";
import { createAuditReads } from "../infrastructure/audit/reads";
import { GUEST_STATUS } from "../people-use-cases";
import { recordProvider } from "./record-provider";

export { allowedEmbedOrigins } from "../infrastructure/administration/embedding";

const PUBLIC_AREA_STATE = Symbol("public areas");
const PUBLIC_FRAME = Symbol("public frame");
const ADMINISTRATION_USE_CASES = Symbol("administration use cases");
export const ADMINISTRATION_OPERATIONS = Symbol("administration operations");

function administrationOperations({
  administration,
  db,
  auth,
  access,
  frame,
}: {
  administration: AdministrationUseCases;
  frame: () => Promise<PublicFrame>;
  db: Database;
  auth: Auth;
  access: Access;
}) {
  const { changeEntry } = administration;
  const embedding = createEmbedOrigins(db, auth, access);
  return {
    publicQueries: [
      operation(
        publicPagesGetFrameQuery,
        limited<PublicContext, PublicPagesGetFrameQuery, PublicFrame>(
          auth.rateLimit,
          rateLimits.publicPages,
          frame,
        ),
      ),
    ],
    commands: [
      operation(pluginCommand, pluginHandler({ db, auth, access })),
      operation(campusesCreateCommand, changeEntry),
      operation(campusesRenameCommand, changeEntry),
      operation(campusesArchiveCommand, changeEntry),
      operation(campusesRestoreCommand, changeEntry),
      operation(personStatusesCreateCommand, changeEntry),
      operation(personStatusesRenameCommand, changeEntry),
      operation(personStatusesArchiveCommand, changeEntry),
      operation(personStatusesRestoreCommand, changeEntry),
      operation(updateParishSettingsCommand, administration.updateSettings),
      operation(embedOriginsAddCommand, embedding.add),
      operation(embedOriginsRemoveCommand, embedding.remove),
    ],
    queries: [
      operation(directoryListVisibleQuery, administration.directory),
      operation(directoryListForManagementQuery, administration.listEntries),
      operation(auditListRecentQuery, administration.audit),
      operation(embedOriginsListQuery, embedding.list),
    ],
  };
}
export type AdministrationOperations = ReturnType<
  typeof administrationOperations
>;

export const administrationProviders: Provider[] = [
  { provide: AUDIT_READS, inject: [Database], useFactory: createAuditReads },
  {
    provide: ADMINISTRATION_USE_CASES,
    inject: [Database, Auth, Access, AUDIT_READS],
    useFactory: (db: Database, auth: Auth, access: Access, audit: AuditReads) =>
      createAdministrationUseCases(db, auth, access, {
        audit,
        check: settingsGuard(db),
      }),
  },
  recordProvider(
    PUBLIC_AREA_STATE,
    PUBLIC_AREAS,
    (areas: PublicAreas) => areas,
  ),
  {
    provide: PUBLIC_FRAME,
    inject: [Database, PUBLIC_AREA_STATE],
    useFactory: createPublicFrame,
  },
  {
    provide: GUEST_STATUS,
    inject: [Database],
    useFactory: createGuestStatus,
  },
  recordProvider(
    ADMINISTRATION_OPERATIONS,
    {
      administration: ADMINISTRATION_USE_CASES,
      frame: PUBLIC_FRAME,
      db: Database,
      auth: Auth,
      access: Access,
    },
    administrationOperations,
  ),
];
