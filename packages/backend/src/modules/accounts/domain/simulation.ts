import { hours } from "@gemeinde/foundation";

/** Every request of a simulation counts; the log names it once per interval. */
export const simulationLogInterval = hours(1);

/**
 * Stands for the person during a simulation, which shows what their rights
 * allow, but nothing that is theirs: services, absences or registrations.
 * Nobody has this id, so no rule about own data ever applies.
 */
export const simulatedPersonId = "00000000-0000-0000-0000-000000000000";

type Right = {
  permission: string;
  level: number;
  scope: { kind: string; id?: string };
};

function covers(held: Right, required: Right) {
  return (
    held.permission === required.permission &&
    held.level >= required.level &&
    (held.scope.kind === "GLOBAL" ||
      (held.scope.kind === required.scope.kind &&
        !!held.scope.id &&
        held.scope.id === required.scope.id))
  );
}

/**
 * A simulation may only show rights the simulating person holds as well:
 * every simulated right must be covered by an own right with the same
 * permission, at least the same level and the same or global scope.
 */
export function maySimulate(
  own: readonly Right[],
  simulated: readonly Right[],
) {
  return simulated.every((required) =>
    own.some((held) => covers(held, required)),
  );
}
