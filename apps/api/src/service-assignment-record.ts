import type { AssignmentAttempt, Prisma } from "@prisma/client";

export const activeAssignmentStates = [
  "REQUESTED",
  "ACCEPTED",
  "SWAP_PENDING",
] as const;

export async function recordAssignmentAnswer(
  tx: Pick<
    Prisma.TransactionClient,
    "assignmentAttempt" | "position" | "swapRequest"
  >,
  attempt: Pick<AssignmentAttempt, "id" | "positionId">,
  answer: "DECLINED" | "ACCEPTED" | "CANCELED",
  answeredAt = new Date(),
) {
  await tx.assignmentAttempt.update({
    where: { id: attempt.id },
    data: { state: answer, answeredAt },
  });
  await tx.position.update({
    where: { id: attempt.positionId },
    data: { state: answer === "ACCEPTED" ? "ACCEPTED" : "OPEN" },
  });
  if (answer !== "ACCEPTED")
    await tx.swapRequest.updateMany({
      where: {
        sourceAttemptId: attempt.id,
        status: { in: ["OFFERED", "AWAITING_APPROVAL"] },
      },
      data: { status: "CANCELED", decidedAt: answeredAt },
    });
}
