import {
  enrollMemberCommand,
  type EnrollMemberCommand,
} from "@gemeinde/contracts/groups";
import { parseInput } from "@gemeinde/foundation";
import { membershipDates, unoccupied } from "../domain/membership.js";
import type { MembershipPeriods } from "./commands.js";
import { announcingState } from "./state-changes.js";

/**
 * Makes somebody an active member from a day on without an end. Active periods
 * stay and the new membership fills the gaps around them; periods in which the
 * person had left or was only requested give way.
 */
export async function enrollMember<Member>(
  command: EnrollMemberCommand,
  tx: MembershipPeriods<Member>,
  now: Date,
) {
  const input = parseInput(enrollMemberCommand, command);
  const { groupId, personId, roleId } = input;
  const { validFrom } = membershipDates(input.validFrom);
  const start = { groupId, personId, from: validFrom, now };
  await announcingState(tx, start, () =>
    fillGaps(tx, { groupId, personId, roleId }, validFrom, now),
  );
}

async function fillGaps<Member>(
  tx: MembershipPeriods<Member>,
  {
    groupId,
    personId,
    roleId,
  }: Pick<EnrollMemberCommand, "groupId" | "personId" | "roleId">,
  validFrom: Date,
  now: Date,
) {
  const periods = await tx.periods(groupId, personId);
  for (const period of periods) {
    if (period.state === "ACTIVE") continue;
    if (period.validTo && period.validTo <= validFrom) continue;
    if (period.validFrom < validFrom) await tx.endPeriod(period.id, validFrom);
    else await tx.archivePeriod(period.id, now);
  }
  const gaps = unoccupied(
    periods.filter(({ state }) => state === "ACTIVE"),
    { validFrom, validTo: null },
  );
  for (const { from, to } of gaps)
    await tx.create(groupId, {
      personId,
      roleId,
      state: "ACTIVE",
      validFrom: from,
      validTo: to,
    });
}
