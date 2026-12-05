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
    throw new UseCaseError(
      "conflict",
      "Dieser Tausch kann nicht mehr freigegeben werden.",
    );
  return true;
}
