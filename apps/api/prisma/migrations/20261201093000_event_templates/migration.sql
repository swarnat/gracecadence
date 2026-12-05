CREATE TABLE "EventTemplate" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "eventGroupId" TEXT NOT NULL REFERENCES "EventGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "eventTypeId" TEXT NOT NULL REFERENCES "EventType"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "venueId" TEXT NOT NULL REFERENCES "Venue"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "durationMinutes" INTEGER NOT NULL CHECK ("durationMinutes" BETWEEN 1 AND 10080),
  "services" JSONB NOT NULL,
  "resourceIds" TEXT[] NOT NULL,
  "archivedAt" TIMESTAMP(3)
);
CREATE INDEX "EventTemplate_eventGroupId_archivedAt_idx" ON "EventTemplate" ("eventGroupId", "archivedAt");
CREATE UNIQUE INDEX "EventTemplate_active_name_key" ON "EventTemplate" ("eventGroupId", "name") WHERE "archivedAt" IS NULL;
ALTER TABLE "AppointmentSeries" ADD COLUMN "templateId" TEXT REFERENCES "EventTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
