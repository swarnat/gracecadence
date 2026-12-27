/** Whether people decide themselves; `deadline` is the last such day. */
export function withinDeadline(offer: { deadline: string }, today: string) {
  return today <= offer.deadline;
}

/** Whether people can register on the day. */
export function isOpen(
  offer: { deadline: string; group: { state: string } },
  today: string,
) {
  return offer.group.state === "ACTIVE" && withinDeadline(offer, today);
}

/** Whether anybody may see the offer on the day. */
export function isPublic(
  offer: { published: boolean; endsOn: string; group: { state: string } },
  today: string,
) {
  return (
    offer.published && offer.group.state === "ACTIVE" && today <= offer.endsOn
  );
}

/** Whether waiting registrations, which are all accepted, get places. */
export function givesPlaces(
  offer: { endsOn: string; group: { state: string } },
  today: string,
) {
  return offer.group.state === "ACTIVE" && today <= offer.endsOn;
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
