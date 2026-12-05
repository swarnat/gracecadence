export function requireFixture<T>(value: T | null | undefined): T {
  if (value === undefined || value === null)
    throw new Error("Expected test fixture was missing");
  return value;
}
