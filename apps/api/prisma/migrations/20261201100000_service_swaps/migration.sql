ALTER TABLE "EventGroup" ADD COLUMN "swapNeedsApproval" BOOLEAN NOT NULL DEFAULT false;
CREATE TYPE "SwapStatus" AS ENUM ('OFFERED', 'AWAITING_APPROVAL', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELED');
CREATE TYPE "SwapAnswer" AS ENUM ('ACCEPTED', 'DECLINED');
CREATE TABLE "SwapRequest" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "positionId" TEXT NOT NULL REFERENCES "Position"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "sourceAttemptId" TEXT NOT NULL REFERENCES "AssignmentAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "offeredById" TEXT NOT NULL REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "replacementId" TEXT REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "proposedPersonId" TEXT,
  "needsApproval" BOOLEAN NOT NULL,
  "status" "SwapStatus" NOT NULL DEFAULT 'OFFERED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "decidedAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "SwapRequest_one_pending_position" ON "SwapRequest" ("positionId") WHERE "status" IN ('OFFERED', 'AWAITING_APPROVAL');
CREATE INDEX "SwapRequest_status_expiresAt_idx" ON "SwapRequest" ("status", "expiresAt");
CREATE INDEX "SwapRequest_offeredById_createdAt_idx" ON "SwapRequest" ("offeredById", "createdAt");
CREATE TABLE "SwapOffer" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "swapId" TEXT NOT NULL REFERENCES "SwapRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "personId" TEXT NOT NULL REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "digest" TEXT NOT NULL UNIQUE,
  "answer" "SwapAnswer",
  "answeredAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "SwapOffer_swapId_personId_key" ON "SwapOffer" ("swapId", "personId");
CREATE INDEX "SwapOffer_personId_answeredAt_idx" ON "SwapOffer" ("personId", "answeredAt");
