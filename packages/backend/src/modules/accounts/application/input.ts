import { UseCaseError } from "@gemeinde/foundation";

export function input<T>(
  schema: {
    safeParse(
      value: unknown,
    ):
      | { success: true; data: T }
      | { success: false; error: { issues: readonly { message: string }[] } };
  },
  value: T,
): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new UseCaseError(
      "invalid",
      result.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  return result.data;
}
