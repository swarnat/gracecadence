type Person = { firstName: string; lastName: string };
type Attempt = {
  id: string;
  requestedAt: string;
  answeredAt: string | null;
  state: string;
  person: Person;
};
type Swap = {
  id: string;
  createdAt: string;
  decidedAt: string | null;
  status: string;
};
type PositionHistoryEntry = {
  id: string;
  at: string;
  label: string;
  person?: Person;
};

export function positionHistory(position: {
  attempts: readonly Attempt[];
  swaps: readonly Swap[];
}): PositionHistoryEntry[] {
  const entries: PositionHistoryEntry[] = [];
  for (const attempt of position.attempts) {
    entries.push({
      id: attempt.id + ":requested",
      at: attempt.requestedAt,
      label: "state.REQUESTED",
      person: attempt.person,
    });
    if (attempt.answeredAt)
      entries.push({
        id: attempt.id + ":answered",
        at: attempt.answeredAt,
        label: "state." + attempt.state,
        person: attempt.person,
      });
  }
  for (const swap of position.swaps) {
    entries.push({
      id: swap.id + ":offered",
      at: swap.createdAt,
      label: "state.SWAP_PENDING",
    });
    if (swap.decidedAt)
      entries.push({
        id: swap.id + ":decided",
        at: swap.decidedAt,
        label: "swap." + swap.status,
      });
  }
  return entries.sort(
    (left, right) => Date.parse(left.at) - Date.parse(right.at),
  );
}
