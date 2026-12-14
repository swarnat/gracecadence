/** The permission that allows exporting the people list. */
const exportPermission = "person.export";

/**
 * Whether an actor may start a people export. One export right in any scope
 * suffices; the export itself only contains people within the actor's scopes.
 */
export function mayExportPeople(
  rights: readonly { readonly permission: string }[],
) {
  return rights.some(({ permission }) => permission === exportPermission);
}
