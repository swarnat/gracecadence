import type { Permission } from "@gemeinde/contracts/access";
import { isParishGroup } from "@gemeinde/contracts/groups";
import type { GroupInput, GroupTypeInput } from "@gemeinde/contracts/groups";
import type { Principal } from "@gemeinde/foundation";

export type NewsletterActor = Principal<
  Permission,
  { groupIds?: string[]; campusId?: string | null }
> & { personId: string };
export type NewsletterGroup = {
  id: string;
  name: string;
  campusId: string | null;
  state: GroupInput["state"];
  purpose: GroupTypeInput["purpose"];
};

/** Only the global right reaches a newsletter of the whole parish. */
export const canManage = (
  actor: NewsletterActor,
  group: NewsletterGroup | null,
) =>
  group
    ? isParishGroup(group) &&
      actor.allows("newsletter.manage", {
        groupIds: [group.id],
        campusId: group.campusId,
      })
    : actor.allows("newsletter.manage");
