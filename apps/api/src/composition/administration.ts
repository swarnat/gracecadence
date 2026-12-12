import {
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
import { Access } from "../access";
import { AUDIT_READS } from "../audit-reads";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createAdministrationUseCases,
  type AdministrationUseCases,
} from "../infrastructure/administration/use-cases";
import { createAuditReads } from "../infrastructure/audit/reads";
import { recordProvider } from "./record-provider";

const ADMINISTRATION_USE_CASES = Symbol("administration use cases");
export const ADMINISTRATION_OPERATIONS = Symbol("administration operations");

function administrationOperations({
  administration,
}: {
  administration: AdministrationUseCases;
}) {
  const { changeEntry } = administration;
  return {
    commands: [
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
    useFactory: createAdministrationUseCases,
  },
  recordProvider(
    ADMINISTRATION_OPERATIONS,
    { administration: ADMINISTRATION_USE_CASES },
    administrationOperations,
  ),
];
