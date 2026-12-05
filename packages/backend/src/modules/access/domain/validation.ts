import { UseCaseError } from "@gemeinde/foundation";

export function validateGrantChoice(input: {
  bundleId?: string | null;
  permission?: string | null;
  scope: string;
  scopeId?: string | null;
}) {
  if (Boolean(input.permission) === Boolean(input.bundleId))
    throw new UseCaseError(
      "invalid",
      "Wähle entweder ein Einzelrecht oder ein Rollenbündel.",
    );
  if ((input.scope === "GLOBAL") === Boolean(input.scopeId))
    throw new UseCaseError("invalid", "Wähle das Ziel des Geltungsbereichs.");
}

export function checkScope<Permission extends string, Scope>(
  scope: Scope,
  keys: Permission[],
  scopes: (permission: Permission) => readonly Scope[],
) {
  const invalid = keys.find((key) => !scopes(key).includes(scope));
  if (invalid)
    throw new UseCaseError(
      "invalid",
      "Der Geltungsbereich ist für dieses Recht ungültig: " + invalid,
    );
}

export function uniquePermissions(entries: { permission: string }[]) {
  if (new Set(entries.map((entry) => entry.permission)).size !== entries.length)
    throw new UseCaseError(
      "invalid",
      "Jedes Recht darf nur einmal im Bündel vorkommen.",
    );
}
