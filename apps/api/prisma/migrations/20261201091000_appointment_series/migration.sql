CREATE TABLE "AppointmentSeries" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "eventGroupId" TEXT NOT NULL REFERENCES "EventGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "venueId" TEXT NOT NULL REFERENCES "Venue"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "title" TEXT NOT NULL,
  "rule" JSONB NOT NULL,
  "endsBefore" DATE
);
CREATE INDEX "AppointmentSeries_eventGroupId_endsBefore_idx" ON "AppointmentSeries" ("eventGroupId", "endsBefore");

CREATE TABLE "SeriesSkip" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "seriesId" TEXT NOT NULL REFERENCES "AppointmentSeries"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "date" DATE NOT NULL
);
CREATE UNIQUE INDEX "SeriesSkip_seriesId_date_key" ON "SeriesSkip" ("seriesId", "date");

ALTER TABLE "Appointment"
  ADD COLUMN "seriesId" TEXT REFERENCES "AppointmentSeries"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD COLUMN "occurrenceDate" DATE,
  ADD COLUMN "detached" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "Appointment_occurrence_fields_check"
    CHECK (("seriesId" IS NULL) = ("occurrenceDate" IS NULL) AND (NOT "detached" OR "seriesId" IS NOT NULL));
CREATE UNIQUE INDEX "Appointment_seriesId_occurrenceDate_key" ON "Appointment" ("seriesId", "occurrenceDate");
