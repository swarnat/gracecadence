import {
  directoryCommand,
  updateParishSettingsCommand,
  type DirectoryCommand,
  type DirectoryResource,
  type UpdateParishSettingsCommand,
} from "@gemeinde/contracts/administration";
import {
  assertWritable,
  parseInput,
  type Principal,
  requireAllowed,
  UseCaseError,
} from "@gemeinde/foundation";

type AdministrationActor = {
  simulation: boolean;
  canManageSettings: boolean;
  /** The audit log shows person data, so it needs full person reading too. */
  canReadAudit: boolean;
};
/** The person.read level that includes every person field. */
const fullPersonRead = 5;

export function administrationActor(
  principal: Principal<"settings.manage" | "audit.read" | "person.read">,
): AdministrationActor {
  return {
    simulation: principal.simulation,
    canManageSettings: principal.allows("settings.manage"),
    canReadAudit:
      principal.allows("audit.read") &&
      principal.allows("person.read", undefined, fullPersonRead),
  };
}
type Port<Tx> = { inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> };
export interface DirectoryTransaction<Entry> {
  create(resource: DirectoryResource, name: string): Promise<Entry>;
  rename(resource: DirectoryResource, id: string, name: string): Promise<Entry>;
  setArchivedAt(
    resource: DirectoryResource,
    id: string,
    at: Date | null,
  ): Promise<Entry>;
  hasActiveEventGroups(campusId: string): Promise<boolean>;
}

function assertWrite(actor: AdministrationActor) {
  assertWritable(actor);
  requireAllowed(actor.canManageSettings);
}

export async function changeDirectoryEntry<Entry>(
  command: DirectoryCommand,
  actor: AdministrationActor,
  port: Port<DirectoryTransaction<Entry>> & { now(): Date },
) {
  assertWrite(actor);
  const request = parseInput(directoryCommand, command);
  const resource = request.name.startsWith("campuses.")
    ? "campuses"
    : "person-statuses";
  return port.inTransaction(async (tx) => {
    switch (request.name) {
      case "campuses.create.v1":
      case "person-statuses.create.v1":
        return tx.create(resource, request.input.name);
      case "campuses.rename.v1":
      case "person-statuses.rename.v1":
        return tx.rename(resource, request.entryId, request.input.name);
      case "campuses.archive.v1":
      case "person-statuses.archive.v1":
        if (
          resource === "campuses" &&
          (await tx.hasActiveEventGroups(request.entryId))
        )
          throw UseCaseError.conflict(
            "Der Standort wird noch von aktiven Eventgruppen verwendet.",
          );
        return tx.setArchivedAt(resource, request.entryId, port.now());
      case "campuses.restore.v1":
      case "person-statuses.restore.v1":
        return tx.setArchivedAt(resource, request.entryId, null);
    }
  });
}

export async function updateParishSettings<View>(
  command: UpdateParishSettingsCommand,
  actor: AdministrationActor,
  port: Port<{
    save(input: UpdateParishSettingsCommand["input"]): Promise<View>;
  }>,
) {
  assertWrite(actor);
  const { input } = parseInput(updateParishSettingsCommand, command);
  return port.inTransaction((tx) => tx.save(input));
}
