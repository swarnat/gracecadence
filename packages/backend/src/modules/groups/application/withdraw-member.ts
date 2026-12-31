import {
  withdrawMemberCommand,
  type WithdrawMemberCommand,
} from "@gemeinde/contracts/groups";
import { parseInput } from "@gemeinde/foundation";
import { membershipDates } from "../domain/membership.js";
import type { MembershipPeriods } from "./commands.js";
import { announcingState } from "./state-changes.js";

/**
 * Ends the memberships with the given roles on a day. Periods that would only
 * start then or later never take effect and are archived.
 */
export async function withdrawMember<Member>(
  command: WithdrawMemberCommand,
  tx: MembershipPeriods<Member>,
  now: Date,
) {
  const input = parseInput(withdrawMemberCommand, command);
  const { validFrom: end } = membershipDates(input.endsOn);
  const { groupId, personId } = input;
  await announcingState(tx, { groupId, personId, from: end, now }, async () => {
    for (const period of await tx.periods(groupId, personId)) {
      if (period.state === "LEFT" || !input.roleIds.includes(period.roleId))
        continue;
      if (period.validTo && period.validTo <= end) continue;
      if (period.validFrom < end) await tx.endPeriod(period.id, end);
      else await tx.archivePeriod(period.id, now);
    }
  });
}
