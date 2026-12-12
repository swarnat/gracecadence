import { UseCaseError } from "./errors.js";

/** The part of a zod schema that input parsing needs. */
export type InputSchema<T> = {
  safeParse(
    value: unknown,
  ):
    | { success: true; data: T }
    | { success: false; error: { issues: readonly { message: string }[] } };
};

/**
 * Parses untrusted input and raises `invalid` with the first issue.
 * Use cases call it at their public boundary, because other modules and
 * workers call them without the HTTP registry.
 */
export function parseInput<T>(schema: InputSchema<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw UseCaseError.invalid(result.error.issues[0]?.message);
  return result.data;
}
