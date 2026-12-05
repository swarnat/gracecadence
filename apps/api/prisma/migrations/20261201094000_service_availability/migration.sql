CREATE TYPE "ServicePreferenceKind" AS ENUM ('PREFERRED', 'RELUCTANT');
CREATE TABLE "Absence" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "personId" TEXT NOT NULL REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "from" DATE NOT NULL,
  "through" DATE NOT NULL,
  "reason" TEXT,
  "archivedAt" TIMESTAMP(3),
  CONSTRAINT "Absence_period_check" CHECK ("from" <= "through")
);
CREATE INDEX "Absence_personId_from_through_idx" ON "Absence" ("personId", "from", "through");
CREATE TABLE "ServicePreference" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "personId" TEXT NOT NULL REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "serviceId" TEXT NOT NULL REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "preference" "ServicePreferenceKind",
  "monthlyLimit" INTEGER CHECK ("monthlyLimit" BETWEEN 1 AND 50)
);
CREATE UNIQUE INDEX "ServicePreference_personId_serviceId_key" ON "ServicePreference"("personId", "serviceId");
