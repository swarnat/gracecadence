import type {
  DirectoryCommand,
  DirectoryResource,
  UpdateParishSettingsCommand,
} from "@gemeinde/contracts/administration";
import type { AuditLog, Campus, Settings } from "@prisma/client";
import type { Actor } from "./access";

export const ADMINISTRATION_USE_CASES = Symbol("administration use cases");

export interface AdministrationUseCases {
  changeEntry(actor: Actor, command: DirectoryCommand): Promise<Campus>;
  updateSettings(
    actor: Actor,
    command: UpdateParishSettingsCommand,
  ): Promise<Settings>;
  directory(
    actor: Actor,
  ): Promise<{ campuses: Campus[]; statuses: Campus[]; settings: Settings }>;
  listEntries(actor: Actor, resource: DirectoryResource): Promise<Campus[]>;
  audit(actor: Actor): Promise<AuditLog[]>;
}
