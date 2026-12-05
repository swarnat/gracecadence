ALTER TYPE "PositionState" ADD VALUE 'CANCELED';
ALTER TABLE "OutboundMail" ADD COLUMN "failedAt" TIMESTAMP(3);
ALTER TABLE "UserAccount" ADD COLUMN "verifiedForAccess" BOOLEAN NOT NULL DEFAULT true;

UPDATE "UserAccount" AS account
SET "verifiedForAccess" = false
WHERE EXISTS (
  SELECT 1
  FROM "AccountToken" AS token
  JOIN "Person" AS person ON person.id = token."personId"
  WHERE token.kind = 'INVITATION'
    AND token."usedAt" IS NOT NULL
    AND NOT token."issuedByAccessManager"
    AND (token."personId" = account."personId"
         OR (person."mergedIntoId" = account."personId" AND token.email = account.email))
);


-- Preserve the delivery outcome for pre-existing failed jobs still retained by pg-boss.
DO $$
BEGIN
  IF to_regclass('pgboss.job') IS NOT NULL THEN
    UPDATE "OutboundMail" AS mail
    SET "failedAt" = COALESCE(job.completed_on, CURRENT_TIMESTAMP), encrypted = ''
    FROM pgboss.job AS job
    WHERE job.name = 'gemeinde-mail'
      AND job.state = 'failed'
      AND job.data->>'id' = mail.id
      AND mail."sentAt" IS NULL
      AND mail."canceledAt" IS NULL;
  END IF;
END $$;
