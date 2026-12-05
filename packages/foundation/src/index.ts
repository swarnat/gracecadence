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

export { agendaTimeline } from "./agenda-timeline.js";
