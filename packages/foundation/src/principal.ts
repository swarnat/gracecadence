import { errorMessages, UseCaseError } from "./errors.js";

/**
 * The acting person as the application layer sees them: whether writes are
 * simulated, and a check of a permission against an optional target. Each
 * module derives its own capabilities from it.
 */
export type Principal<Permission extends string = string, Target = unknown> = {
  simulation: boolean;
  allows(permission: Permission, target?: Target, level?: number): boolean;
};

/** Rejects writes while a person is simulated. */
export function assertWritable(actor: { simulation: boolean }) {
  if (actor.simulation) throw UseCaseError.forbidden(errorMessages.readOnly);
}

/** Raises `forbidden` unless the condition holds. */
export function requireAllowed(
  allowed: boolean,
  message: string = errorMessages.forbidden,
): asserts allowed {
  if (!allowed) throw UseCaseError.forbidden(message);
}

/** Raises `forbidden` unless the actor holds the permission for the target. */
export function requirePermission<Permission extends string, Target>(
  actor: Principal<Permission, Target>,
  permission: Permission,
  target?: Target,
  level?: number,
) {
  requireAllowed(actor.allows(permission, target, level));
}
