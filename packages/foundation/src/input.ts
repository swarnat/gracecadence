import { UseCaseError } from "./errors.js";

/** The part of a zod schema that input parsing needs. */
export type InputSchema<T> = {
  safeParse(value: unknown):
    | { success: true; data: T }
    | {
        success: false;
        error: {
          issues: readonly {
            message: string;
            path?: readonly PropertyKey[];
          }[];
        };
      };
};

/**
 * Parses untrusted input and raises `invalid` with the first issue as message
 * and all issues as details.
 * Use cases call it at their public boundary, because other modules and
 * workers call them without the HTTP registry.
 */
export function parseInput<T>(schema: InputSchema<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const { issues } = result.error;
    throw UseCaseError.invalid(
      issues[0]?.message,
      issues.map(({ path = [], message }) => ({
        path: path.map(String).join("."),
        message,
      })),
    );
  }
  return result.data;
}
