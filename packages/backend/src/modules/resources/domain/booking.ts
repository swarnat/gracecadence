import { assertPeriod, UseCaseError } from "@gemeinde/foundation";

export type BookingStatus = "REQUESTED" | "CONFIRMED" | "REJECTED" | "CANCELED";
export type BookingDecisionStatus = Extract<
  BookingStatus,
  "CONFIRMED" | "REJECTED"
>;
export type BookingMode = "DIRECT" | "APPROVAL";

/** The longest period that one booking list may cover. */
const bookingListMaxDays = 93;

export function bookingPeriod(input: { startsAt: string; endsAt: string }) {
  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  assertPeriod(startsAt, endsAt);
  return { startsAt, endsAt };
}

/** The period of a booking list, limited to `bookingListMaxDays`. */
export function bookingListPeriod(input: { startsAt: string; endsAt: string }) {
  const period = bookingPeriod(input);
  assertPeriod(period.startsAt, period.endsAt, {
    maxDays: bookingListMaxDays,
    tooLong: `Wähle einen Zeitraum von höchstens ${bookingListMaxDays} Tagen.`,
  });
  return period;
}

export function bookingStatus(
  mode: BookingMode,
  overlaps: boolean,
): BookingStatus {
  return mode === "DIRECT" && !overlaps ? "CONFIRMED" : "REQUESTED";
}

export function assertReason(decision: BookingDecisionStatus, reason: string) {
  if (decision === "REJECTED" && !reason.trim())
    throw UseCaseError.invalid("Gib einen Grund für die Ablehnung ein.");
}

export function bookingDecision(
  status: BookingStatus,
  decision: BookingDecisionStatus,
  overlaps: boolean,
  reason: string,
) {
  if (status === decision) return false;
  if (status !== "REQUESTED")
    throw UseCaseError.conflict(
      "Über diese Buchung wurde bereits entschieden.",
    );
  assertReason(decision, reason);
  if (decision === "CONFIRMED" && overlaps)
    throw UseCaseError.conflict(
      "Die Ressource ist in diesem Zeitraum bereits belegt.",
    );
  return true;
}
