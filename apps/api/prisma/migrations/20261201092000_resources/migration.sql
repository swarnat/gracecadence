CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TYPE "ResourceKind" AS ENUM ('ROOM', 'VEHICLE', 'EQUIPMENT');
CREATE TYPE "ResourceMode" AS ENUM ('DIRECT', 'APPROVAL');
CREATE TYPE "BookingState" AS ENUM ('REQUESTED', 'CONFIRMED', 'REJECTED', 'CANCELED');
CREATE TYPE "BookingOrigin" AS ENUM ('MANUAL', 'VENUE', 'TEMPLATE');

CREATE TABLE "Resource" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "kind" "ResourceKind" NOT NULL,
  "mode" "ResourceMode" NOT NULL,
  "campusId" TEXT NOT NULL REFERENCES "Campus"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "approvalGroupId" TEXT REFERENCES "Group"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "venueId" TEXT REFERENCES "Venue"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "archivedAt" TIMESTAMP(3),
  CONSTRAINT "Resource_venue_kind_check" CHECK ("venueId" IS NULL OR "kind" = 'ROOM'),
  CONSTRAINT "Resource_approval_group_check" CHECK (("mode" = 'APPROVAL') = ("approvalGroupId" IS NOT NULL))
);
CREATE INDEX "Resource_campusId_kind_archivedAt_idx" ON "Resource" ("campusId", "kind", "archivedAt");
CREATE UNIQUE INDEX "Resource_active_venue_key" ON "Resource" ("venueId") WHERE "archivedAt" IS NULL;
CREATE UNIQUE INDEX "Resource_active_name_key" ON "Resource" ("campusId", "name") WHERE "archivedAt" IS NULL;

CREATE TABLE "Booking" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "resourceId" TEXT NOT NULL REFERENCES "Resource"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "appointmentId" TEXT REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "eventId" TEXT REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "startsAt" TIMESTAMPTZ(3) NOT NULL,
  "endsAt" TIMESTAMPTZ(3) NOT NULL,
  "status" "BookingState" NOT NULL,
  "origin" "BookingOrigin" NOT NULL DEFAULT 'MANUAL',
  "requestedById" TEXT REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "decidedById" TEXT REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "decidedAt" TIMESTAMP(3),
  "reason" TEXT,
  CONSTRAINT "Booking_period_check" CHECK ("startsAt" < "endsAt"),
  CONSTRAINT "Booking_confirmed_resource_period_excl" EXCLUDE USING gist (
    "resourceId" WITH =,
    tstzrange("startsAt", "endsAt", '[)') WITH &&
  ) WHERE ("status" = 'CONFIRMED')
);
CREATE INDEX "Booking_eventId_status_idx" ON "Booking" ("eventId", "status");
CREATE INDEX "Booking_resourceId_startsAt_endsAt_idx" ON "Booking" ("resourceId", "startsAt", "endsAt");
CREATE INDEX "Booking_appointmentId_status_idx" ON "Booking" ("appointmentId", "status");
