import {
  transferMembershipsCommand,
  type TransferMembershipsCommand,
} from "@gemeinde/contracts/groups";
import { parseInput, UseCaseError } from "@gemeinde/foundation";
import { unoccupied } from "../domain/membership.js";

type Membership = {
  id: string;
  groupId: string;
  roleId: string;
  state: "ACTIVE" | "PENDING" | "LEFT";
  validFrom: Date;
  validTo: Date | null;
};

export interface TransferMembershipsTransaction {
  loadMemberships(id: string, groupId?: string): Promise<Membership[]>;
  transferMembership(membershipId: string, toPersonId: string): Promise<void>;
  archiveMembership(membershipId: string, now: Date): Promise<void>;
  addMembership(
    personId: string,
    membership: Omit<Membership, "id">,
  ): Promise<void>;
}

/** Whether a left version of the target lies apart from an active membership. */
const separate = (version: Membership, membership: Membership) =>
  version.state !== "LEFT" ||
  (version.validTo !== null && version.validTo <= membership.validFrom) ||
  (membership.validTo !== null && membership.validTo <= version.validFrom);

/** Copies a membership as new versions for the gaps of the target person. */
async function addPieces(
  tx: TransferMembershipsTransaction,
  toPersonId: string,
  { groupId, roleId, state }: Membership,
  pieces: { from: Date; to: Date | null }[],
) {
  for (const { from, to } of pieces)
    await tx.addMembership(toPersonId, {
      groupId,
      roleId,
      state,
      validFrom: from,
      validTo: to,
    });
}

/**
 * An active membership wins over overlapping left versions of the target:
 * those are archived and only their uncovered parts remain.
 */
async function yieldLeftVersions(
  tx: TransferMembershipsTransaction,
  { membership, versions, toPersonId, archivedAt }: Transfer,
) {
  const remaining: Membership[] = [];
  for (const version of versions) {
    if (separate(version, membership)) {
      remaining.push(version);
      continue;
    }
    await tx.archiveMembership(version.id, archivedAt);
    await addPieces(tx, toPersonId, version, unoccupied([membership], version));
  }
  return remaining;
}

type Transfer = {
  membership: Membership;
  versions: Membership[];
  toPersonId: string;
  archivedAt: Date;
};

async function transferOne(
  tx: TransferMembershipsTransaction,
  transfer: Transfer,
) {
  const { membership, toPersonId, archivedAt } = transfer;
  const versions =
    membership.state === "ACTIVE"
      ? await yieldLeftVersions(tx, transfer)
      : transfer.versions;
  const pieces = unoccupied(versions, membership);
  const [piece] = pieces;
  if (
    piece &&
    pieces.length === 1 &&
    +piece.from === +membership.validFrom &&
    +(piece.to ?? 0) === +(membership.validTo ?? 0)
  ) {
    await tx.transferMembership(membership.id, toPersonId);
    return;
  }
  await tx.archiveMembership(membership.id, archivedAt);
  await addPieces(tx, toPersonId, membership, pieces);
}

export async function transferMemberships(
  command: TransferMembershipsCommand,
  tx: TransferMembershipsTransaction,
) {
  const { fromPersonId, toPersonId, archivedAt } = parseInput(
    transferMembershipsCommand,
    command,
  );
  if (fromPersonId === toPersonId)
    throw UseCaseError.invalid("Wähle zwei verschiedene Personen aus.");

  for (const membership of await tx.loadMemberships(fromPersonId))
    await transferOne(tx, {
      membership,
      versions: await tx.loadMemberships(toPersonId, membership.groupId),
      toPersonId,
      archivedAt,
    });
}
