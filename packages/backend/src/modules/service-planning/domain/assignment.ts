import { UseCaseError } from "@gemeinde/foundation";

export type AssignmentState = {
  id: string;
  personId: string;
  state: string;
  answeredAt: Date | null;
  expiresAt: Date;
  startsAt: Date;
  unavailable: boolean;
  responseAllowed: boolean;
};

export function canRespond(
  assignment: AssignmentState,
  now: Date,
  viaLink: boolean,
) {
  return (
    assignment.responseAllowed &&
    assignment.startsAt > now &&
    ((assignment.state === "REQUESTED" && assignment.expiresAt > now) ||
      (!viaLink && assignment.state === "ACCEPTED"))
  );
}

export function availableAssignment<Assignment extends AssignmentState>(
  assignment: Assignment | null,
  now: Date,
  viaLink: boolean,
): Assignment {
  if (
    !assignment ||
    assignment.unavailable ||
    (viaLink &&
      (!assignment.responseAllowed ||
        assignment.expiresAt <= now ||
        assignment.answeredAt ||
        assignment.state !== "REQUESTED"))
  )
    throw new UseCaseError("gone", "Diese Anfrage ist nicht mehr verfügbar.");
  return assignment;
}

type Assignment = {
  personId: string;
  position: { eventId: string; serviceId: string };
};

export function doubleAssigned(
  assignments: Assignment[],
  keepId: string,
  dropId: string,
) {
  const key = ({ position }: Assignment) =>
    position.eventId + ":" + position.serviceId;
  const retained = new Set(
    assignments.filter(({ personId }) => personId === keepId).map(key),
  );
  return assignments.some(
    (assignment) =>
      assignment.personId === dropId && retained.has(key(assignment)),
  );
}

export function requestDeadline(startsAt: Date, requestedAt: Date) {
  return new Date(Math.min(+startsAt, +requestedAt + 90 * 24 * 3_600_000));
}
