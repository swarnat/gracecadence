export type UseCaseErrorCode =
  | "invalid"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "gone"
  | "too_large"
  | "unauthorized"
  | "rate_limited";

export class UseCaseError extends Error {
  constructor(
    readonly code: UseCaseErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "UseCaseError";
  }
}

/**
 * The acting person as the application layer sees them: whether writes are
 * simulated, and a check of a permission against an optional target. Each
 * module derives its own capabilities from it.
 */
export type Principal<Permission extends string = string, Target = unknown> = {
  simulation: boolean;
  allows(permission: Permission, target?: Target, level?: number): boolean;
};

export { agendaTimeline } from "./agenda-timeline.js";
