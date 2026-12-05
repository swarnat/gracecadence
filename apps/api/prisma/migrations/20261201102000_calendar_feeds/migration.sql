CREATE TABLE "CalendarFeedToken" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "personId" TEXT NOT NULL,
  "accountId" TEXT NOT NULL REFERENCES "UserAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "eventGroupId" TEXT REFERENCES "EventGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "digest" TEXT NOT NULL UNIQUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3)
);
CREATE INDEX "CalendarFeedToken_accountId_revokedAt_idx" ON "CalendarFeedToken" ("accountId", "revokedAt");
