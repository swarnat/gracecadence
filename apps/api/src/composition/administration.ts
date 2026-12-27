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
import type { Provider } from "@nestjs/common";
import { pluginHandler, settingsGuard } from "../infrastructure/plugins/store";
import { Access } from "../access";
import { AUDIT_READS, type AuditReads } from "../audit-reads";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createAdministrationUseCases,
  type AdministrationUseCases,
} from "../infrastructure/administration/use-cases";
import { createGuestStatus } from "../infrastructure/administration/guest-status";
import { createAuditReads } from "../infrastructure/audit/reads";
import { GUEST_STATUS } from "../people-use-cases";
import { recordProvider } from "./record-provider";

const ADMINISTRATION_USE_CASES = Symbol("administration use cases");
export const ADMINISTRATION_OPERATIONS = Symbol("administration operations");

function administrationOperations({
  administration,
  db,
  auth,
  access,
}: {
  administration: AdministrationUseCases;
  db: Database;
  auth: Auth;
  access: Access;
}) {
  const { changeEntry } = administration;
  return {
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
    ],
    queries: [
      operation(directoryListVisibleQuery, administration.directory),
      operation(directoryListForManagementQuery, administration.listEntries),
      operation(auditListRecentQuery, administration.audit),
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
  {
    provide: GUEST_STATUS,
    inject: [Database],
    useFactory: createGuestStatus,
  },
  recordProvider(
    ADMINISTRATION_OPERATIONS,
    {
      administration: ADMINISTRATION_USE_CASES,
      db: Database,
      auth: Auth,
      access: Access,
    },
    administrationOperations,
  ),
];
