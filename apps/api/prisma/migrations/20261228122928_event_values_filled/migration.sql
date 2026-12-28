-- AlterTable
ALTER TABLE "EventCustomData" ADD COLUMN "filled" BOOLEAN NOT NULL DEFAULT false;

-- Whether somebody left the values empty on purpose is not known for existing
-- records, so nothing is filled in there. Events from templates that nobody
-- changed still have revision 0.
UPDATE "EventCustomData" SET "filled" = true WHERE "revision" > 0;
