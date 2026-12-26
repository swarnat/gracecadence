import {
  enrollMemberCommand,
  type EnrollMemberCommand,
} from "@gemeinde/contracts/groups";
import { parseInput } from "@gemeinde/foundation";
import { membershipDates, planMembershipPeriod } from "../domain/membership.js";
import { replaceCurrentPeriod, type MembershipPeriods } from "./commands.js";

/**
 * Adds an open-ended active membership. Later periods in which the person had
 * left or was only requested give way; a later active one stays.
 */
export async function enrollMember<Member>(
  command: EnrollMemberCommand,
  tx: MembershipPeriods<Member>,
  now: Date,
) {
  const {
    groupId,
    personId,
    roleId,
    validFrom: day,
  } = parseInput(enrollMemberCommand, command);
  const { validFrom } = membershipDates(day);
  const periods = await tx.periods(groupId, personId);
  const outdated = periods.filter(
    (period) => period.validFrom > validFrom && period.state !== "ACTIVE",
  );
  for (const { id } of outdated) await tx.archivePeriod(id, now);
  const { current, validTo, replace } = planMembershipPeriod(
    periods.filter((period) => !outdated.includes(period)),
    validFrom,
    null,
  );
  if (current)
    await replaceCurrentPeriod(tx, current, {
      groupId,
      personId,
      validFrom,
      validTo,
      archiveAt: replace ? now : null,
    });
  await tx.create(groupId, {
    personId,
    roleId,
    state: "ACTIVE",
    validFrom,
    validTo,
  });
}
