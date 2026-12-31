import type { Permission } from "@gemeinde/contracts/access";
import type { Principal } from "@gemeinde/foundation";

export type FollowUpTarget = { groupIds?: string[]; campusId?: string | null };
export type FollowUpActor = Principal<Permission, FollowUpTarget> & {
  personId: string;
};

export const readFollowUps = "followup.read" satisfies Permission;
export const manageFollowUps = "followup.manage" satisfies Permission;
/** Contact details show from this level of the right to see people. */
const contactLevel = 3;

type Rated = {
  responsibleId: string | null;
  source: string;
  completedAt: Date | null;
  target: FollowUpTarget;
};

/** What the actor may do with a follow-up, decided on every access. */
export function followUpRights(
  actor: FollowUpActor,
  { responsibleId, source, completedAt, target }: Rated,
) {
  const manage = actor.allows(manageFollowUps, target);
  const own = responsibleId === actor.personId;
  return {
    read: own || manage || actor.allows(readFollowUps, target),
    edit: own || manage,
    manage,
    person: actor.allows("person.read", target),
    // Guests gave their details so that somebody can answer them.
    contact:
      actor.allows("person.read", target, contactLevel) ||
      (own && !completedAt && source === "CONTACT"),
  };
}
