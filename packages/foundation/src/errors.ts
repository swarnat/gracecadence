export type UseCaseErrorCode =
  | "invalid"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "gone"
  | "too_large"
  | "unsupported_media_type"
  | "unauthorized"
  | "rate_limited";

/** Standard texts for errors that many use cases raise. */
export const errorMessages = {
  invalid: "Die Eingaben sind ungültig.",
  forbidden: "Für diese Aktion fehlt die Berechtigung.",
  notFound: "Eintrag nicht gefunden.",
  readOnly: "Die Rechte-Simulation ist schreibgeschützt.",
  unauthorized: "Bitte melde dich an.",
  periodOrder: "Das Ende muss nach dem Beginn liegen.",
} as const;

/** One rejected input field: its dotted path and the reason. */
export type InputIssue = { path: string; message: string };

export class UseCaseError extends Error {
  constructor(
    readonly code: UseCaseErrorCode,
    message: string,
    /** The rejected fields of an `invalid` input, if known. */
    readonly details?: readonly InputIssue[],
  ) {
    super(message);
    this.name = "UseCaseError";
  }

  static invalid(
    message: string = errorMessages.invalid,
    details?: readonly InputIssue[],
  ) {
    return new UseCaseError("invalid", message, details);
  }

  static unauthorized(message: string = errorMessages.unauthorized) {
    return new UseCaseError("unauthorized", message);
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

/** Raises `conflict` when the record changed since the caller loaded it. */
export function assertRevision(
  current: number,
  expected: number,
  message = "Die Daten wurden inzwischen geändert. Bitte lade sie neu.",
) {
  if (current !== expected) throw UseCaseError.conflict(message);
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
