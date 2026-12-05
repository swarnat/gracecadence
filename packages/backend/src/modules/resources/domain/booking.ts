import { UseCaseError } from "@gemeinde/foundation";

export function bookingPeriod(input: { startsAt: string; endsAt: string }) {
  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  if (!(startsAt < endsAt))
    throw new UseCaseError("invalid", "Das Ende muss nach dem Beginn liegen.");
  return { startsAt, endsAt };
}

export function bookingStatus(mode: "DIRECT" | "APPROVAL", overlaps: boolean) {
  return mode === "DIRECT" && !overlaps ? "CONFIRMED" : "REQUESTED";
}

export function bookingDecision(
  status: "REQUESTED" | "CONFIRMED" | "REJECTED" | "CANCELED",
  decision: "CONFIRMED" | "REJECTED",
  overlaps: boolean,
  reason: string,
) {
  if (status === decision) return false;
  if (status !== "REQUESTED")
    throw new UseCaseError(
      "conflict",
      "Über diese Buchung wurde bereits entschieden.",
    );
  if (decision === "REJECTED" && !reason.trim())
    throw new UseCaseError("invalid", "Gib einen Grund für die Ablehnung ein.");
  if (decision === "CONFIRMED" && overlaps)
    throw new UseCaseError(
      "conflict",
      "Die Ressource ist in diesem Zeitraum bereits belegt.",
    );
  return true;
}
