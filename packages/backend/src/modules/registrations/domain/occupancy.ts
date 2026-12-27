/** Whether people can register on the day; `deadline` is the last one. */
export function isOpen(
  offer: { deadline: string; group: { state: string } },
  today: string,
) {
  return offer.group.state === "ACTIVE" && today <= offer.deadline;
}

/** Members who take part; a requested membership takes no place. */
export function activeMembers<Member extends { state: "ACTIVE" | "PENDING" }>(
  members: readonly Member[],
) {
  return members.filter(({ state }) => state === "ACTIVE");
}

/** The staff may enter more people than there are places. */
export function freePlaces(capacity: number, taken: number) {
  return Math.max(0, capacity - taken);
}
