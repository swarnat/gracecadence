export type UseCaseErrorCode =
  | "invalid"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "gone"
  | "too_large"
  | "unauthorized"
  | "rate_limited";

/** Standard texts for errors that many use cases raise. */
export const errorMessages = {
  invalid: "Die Eingaben sind ungültig.",
  forbidden: "Für diese Aktion fehlt die Berechtigung.",
  notFound: "Eintrag nicht gefunden.",
  readOnly: "Die Rechte-Simulation ist schreibgeschützt.",
  periodOrder: "Das Ende muss nach dem Beginn liegen.",
} as const;

export class UseCaseError extends Error {
  constructor(
    readonly code: UseCaseErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "UseCaseError";
  }

  static invalid(message: string = errorMessages.invalid) {
    return new UseCaseError("invalid", message);
  }

  static forbidden(message: string = errorMessages.forbidden) {
    return new UseCaseError("forbidden", message);
  }

  static notFound(message: string = errorMessages.notFound) {
    return new UseCaseError("not_found", message);
  }

  static conflict(message: string) {
    return new UseCaseError("conflict", message);
  }
}

/** Returns the value or raises `not_found` when it is missing. */
export function requireFound<T>(
  value: T | null | undefined,
  message: string = errorMessages.notFound,
): T {
  if (value === null || value === undefined)
    throw UseCaseError.notFound(message);
  return value;
}
