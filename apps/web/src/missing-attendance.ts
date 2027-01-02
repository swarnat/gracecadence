import { attendanceStates } from "@gemeinde/contracts/registrations";
import { addDays } from "./date";
import type { OfferGroup } from "./types";

/** How far back missing numbers are asked for, as for events. */
const reachDays = 365;

/** Offers that began in the last year and lack the number of participants. */
export function offersWithoutAttendance(groups: OfferGroup[], today: string) {
  const first = addDays(today, -reachDays);
  return groups.filter(
    ({ offer, canManage, state }) =>
      canManage &&
      attendanceStates.some((counted) => counted === state) &&
      offer?.attended === null &&
      offer.startsOn <= today &&
      offer.startsOn >= first,
  );
}
