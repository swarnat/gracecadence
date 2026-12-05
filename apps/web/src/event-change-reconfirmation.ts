export function canReconfirm(assignments: readonly { state: string }[]) {
  return assignments.some(
    ({ state }) => state === "ACCEPTED" || state === "SWAP_PENDING",
  );
}
