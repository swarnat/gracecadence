import {
  personAssignmentCommand,
  type CheckPersonAssignmentConflicts,
  type PersonAssignmentCommand,
} from "@gemeinde/contracts/service-planning";
import { parseInput, UseCaseError } from "@gemeinde/foundation";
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
    throw UseCaseError.conflict(
      "Für denselben kommenden Dienst sind beide Personen eingeteilt. Kläre zuerst die doppelte Besetzung.",
    );
}

export async function changePersonAssignments(
  command: PersonAssignmentCommand,
  tx: PersonAssignmentTransaction,
) {
  const request = parseInput(personAssignmentCommand, command);
  if (request.name === "service-assignments.release-for-person.v1") {
    const { personId, positions } = request;
    for (const assignment of await tx.releasableAssignments(
      personId,
      positions,
    ))
      await tx.decline(assignment);
  } else {
    const { fromPersonId, toPersonId } = request;
    if (fromPersonId === toPersonId)
      throw UseCaseError.invalid("Wähle zwei verschiedene Personen aus.");
    await tx.transferAssignments(fromPersonId, toPersonId);
  }
}
