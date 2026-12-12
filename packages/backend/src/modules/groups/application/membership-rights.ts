import { permissions, type Permission } from "@gemeinde/contracts/access";

type Right = {
  permission: Permission;
  level: number;
  scope: { kind: string; id?: string };
};

/**
 * The person rights an actor gains through membership in `groupId`. Adding
 * someone to that group would let the actor see or mail them, so the actor
 * must already reach the person through each of these rights.
 */
export function rightsGainedThroughGroup(
  rights: readonly Right[],
  groupId: string,
) {
  return rights
    .filter(
      ({ permission, scope, level }) =>
        (permission.startsWith("person.") || permission === "mail.send") &&
        level >= permissions[permission].level &&
        scope.kind === "GROUP" &&
        scope.id === groupId,
    )
    .map(({ permission, level }) => ({ permission, level }));
}
