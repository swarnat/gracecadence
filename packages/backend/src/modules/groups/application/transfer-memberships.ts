import {
  transferMembershipsCommand,
  type TransferMembershipsCommand,
} from "@gemeinde/contracts/groups";
import { UseCaseError } from "@gemeinde/foundation";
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

export async function transferMemberships(
  command: TransferMembershipsCommand,
  tx: TransferMembershipsTransaction,
) {
  const parsed = transferMembershipsCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { fromPersonId, toPersonId, archivedAt } = parsed.data;
  if (fromPersonId === toPersonId)
    throw new UseCaseError("invalid", "Wähle zwei verschiedene Personen aus.");

  for (const membership of await tx.loadMemberships(fromPersonId)) {
    let versions = await tx.loadMemberships(toPersonId, membership.groupId);
    if (membership.state === "ACTIVE") {
      const remaining: Membership[] = [];
      for (const version of versions) {
        if (
          version.state !== "LEFT" ||
          (version.validTo && version.validTo <= membership.validFrom) ||
          (membership.validTo && membership.validTo <= version.validFrom)
        ) {
          remaining.push(version);
          continue;
        }
        await tx.archiveMembership(version.id, archivedAt);
        const { groupId, roleId, state } = version;
        for (const { from, to } of unoccupied([membership], version))
          await tx.addMembership(toPersonId, {
            groupId,
            roleId,
            state,
            validFrom: from,
            validTo: to,
          });
      }
      versions = remaining;
    }
    const pieces = unoccupied(versions, membership);
    const [piece] = pieces;
    if (
      piece &&
      pieces.length === 1 &&
      +piece.from === +membership.validFrom &&
      +(piece.to ?? 0) === +(membership.validTo ?? 0)
    ) {
      await tx.transferMembership(membership.id, toPersonId);
      continue;
    }
    await tx.archiveMembership(membership.id, archivedAt);
    const { groupId, roleId, state } = membership;
    for (const { from, to } of pieces)
      await tx.addMembership(toPersonId, {
        groupId,
        roleId,
        state,
        validFrom: from,
        validTo: to,
      });
  }
}
