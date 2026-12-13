import { UseCaseError } from "@gemeinde/foundation";

type Answer = "ACCEPTED" | "DECLINED";
export function swapResponse(
  current: { answer: Answer | null; status: string; expiresAt: Date },
  answer: Answer,
  now: Date,
) {
  if (current.answer === answer) return false;
  if (
    current.answer ||
    current.status !== "OFFERED" ||
    current.expiresAt <= now
  )
    throw new UseCaseError(
      "gone",
      "Dieses Tauschangebot ist nicht mehr verfügbar.",
    );
  return true;
}
export function swapApproval(
  status: string,
  approve: boolean,
  expiresAt: Date,
  now: Date,
) {
  if ((approve && status === "ACCEPTED") || (!approve && status === "DECLINED"))
    return false;
  if (status !== "AWAITING_APPROVAL" || expiresAt <= now)
    throw UseCaseError.conflict(
      "Dieser Tausch kann nicht mehr freigegeben werden.",
    );
  return true;
}

/** State of a service position; swap.test.ts keeps it equal to the contract. */
export type PositionState =
  | "OPEN"
  | "REQUESTED"
  | "ACCEPTED"
  | "DECLINED"
  | "SWAP_PENDING"
  | "RECONFIRM_PENDING"
  | "CANCELED";

/** The facts about an assignment that decide whether it can be swapped. */
export type SwapTarget = {
  attemptState: string;
  superseded: boolean;
  positionState: PositionState;
  /** Position, event, event group or appointment is archived. */
  archived: boolean;
  startsAt: Date;
};

/**
 * One rule for both phases of a swap: an accepted, current assignment of a
 * future, active event can be offered while the position is ACCEPTED, and an
 * offered swap stays valid while the position is SWAP_PENDING.
 */
export function swapPossible(
  target: SwapTarget,
  now: Date,
  phase: "offer" | "pending" = "offer",
) {
  return (
    target.attemptState === "ACCEPTED" &&
    !target.superseded &&
    !target.archived &&
    target.startsAt > now &&
    target.positionState === (phase === "offer" ? "ACCEPTED" : "SWAP_PENDING")
  );
}
