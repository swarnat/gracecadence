import {
  personAssignmentCommand,
  type CheckPersonAssignmentConflicts,
  type PersonAssignmentCommand,
} from "@gemeinde/contracts/service-planning";
import { UseCaseError } from "@gemeinde/foundation";
import { doubleAssigned } from "../domain/assignment.js";

export interface PersonAssignmentTransaction {
  releasableAssignments(
    personId: string,
    positions: "requested" | "active",
  ): Promise<{ id: string; positionId: string }[]>;
  decline(assignment: { id: string; positionId: string }): Promise<void>;
  transferAssignments(fromPersonId: string, toPersonId: string): Promise<void>;
}

export async function checkPersonAssignmentConflicts(
  { fromPersonId, toPersonId, now }: CheckPersonAssignmentConflicts,
  upcomingAssignments: (
    ids: string[],
    now: Date,
  ) => Promise<Parameters<typeof doubleAssigned>[0]>,
) {
  const assignments = await upcomingAssignments(
    [toPersonId, fromPersonId],
    now,
  );
  if (doubleAssigned(assignments, toPersonId, fromPersonId))
    throw new UseCaseError(
      "conflict",
      "Für denselben kommenden Dienst sind beide Personen eingeteilt. Kläre zuerst die doppelte Besetzung.",
    );
}

export async function changePersonAssignments(
  command: PersonAssignmentCommand,
  tx: PersonAssignmentTransaction,
) {
  const parsed = personAssignmentCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  if (parsed.data.name === "service-assignments.release-for-person.v1") {
    const { personId, positions } = parsed.data;
    for (const assignment of await tx.releasableAssignments(
      personId,
      positions,
    ))
      await tx.decline(assignment);
  } else {
    const { fromPersonId, toPersonId } = parsed.data;
    if (fromPersonId === toPersonId)
      throw new UseCaseError(
        "invalid",
        "Wähle zwei verschiedene Personen aus.",
      );
    await tx.transferAssignments(fromPersonId, toPersonId);
  }
}
