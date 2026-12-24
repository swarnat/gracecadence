import type { Member, OfferInput } from "./types";

/**
 * The day whose members matter: the first day before the offer starts, today
 * while it runs and the last day afterwards.
 */
export function offerDay(
  { startsOn, endsOn }: Pick<OfferInput, "startsOn" | "endsOn">,
  today: string,
) {
  if (today < startsOn) return startsOn;
  return today > endsOn ? endsOn : today;
}

/** Number of people whose role takes a place. */
export function takenPlaces(
  members: readonly Pick<Member, "personId" | "roleId">[],
  { occupyingRoleIds }: Pick<OfferInput, "occupyingRoleIds">,
) {
  return new Set(
    members
      .filter(({ roleId }) => occupyingRoleIds.includes(roleId))
      .map(({ personId }) => personId),
  ).size;
}
