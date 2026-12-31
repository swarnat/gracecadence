import type { Group } from "./types";

/** Names of the roles in one group, or in all of them, each once. */
export const roleNames = (
  groups: readonly Pick<Group, "id" | "type">[],
  groupId?: string,
) => {
  const chosen = groups.filter(({ id }) => !groupId || id === groupId);
  const names = chosen.flatMap(({ type }) =>
    type.roles.map(({ name }) => name),
  );
  return [...new Set(names)].sort((one, other) => one.localeCompare(other));
};
