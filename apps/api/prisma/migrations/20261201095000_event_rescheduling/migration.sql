ALTER TYPE "PositionState" ADD VALUE 'RECONFIRM_PENDING';
ALTER TABLE "Appointment" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "AssignmentAttempt" ADD COLUMN "reconfirm" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "supersededAt" TIMESTAMP(3);
CREATE TABLE "ChangeNotice" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "eventId" TEXT NOT NULL REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "revision" INTEGER NOT NULL,
  "previous" JSONB NOT NULL,
  "next" JSONB NOT NULL,
  "reconfirm" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "ChangeNotice_eventId_revision_key" ON "ChangeNotice" ("eventId", "revision");
CREATE TABLE "EventOutbox" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "eventId" TEXT NOT NULL REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "revision" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "EventOutbox_eventId_revision_name_key" ON "EventOutbox" ("eventId", "revision", "name");

DROP INDEX "AssignmentAttempt_one_current_per_position";
CREATE UNIQUE INDEX "AssignmentAttempt_one_current_per_position"
  ON "AssignmentAttempt" ("positionId")
  WHERE "supersededAt" IS NULL AND "state" IN ('REQUESTED', 'ACCEPTED', 'SWAP_PENDING');
