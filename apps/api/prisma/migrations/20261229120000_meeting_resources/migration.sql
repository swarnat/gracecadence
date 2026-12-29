-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "meetingId" TEXT;

-- AlterTable

-- CreateTable
CREATE TABLE "MeetingSeriesResource" (
    "id" TEXT NOT NULL,
    "seriesId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "MeetingSeriesResource_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MeetingSeriesResource_resourceId_idx" ON "MeetingSeriesResource"("resourceId");

-- CreateIndex
CREATE UNIQUE INDEX "MeetingSeriesResource_seriesId_resourceId_key" ON "MeetingSeriesResource"("seriesId", "resourceId");

-- CreateIndex
CREATE INDEX "Booking_meetingId_status_idx" ON "Booking"("meetingId", "status");

-- AddForeignKey
ALTER TABLE "MeetingSeriesResource" ADD CONSTRAINT "MeetingSeriesResource_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "MeetingSeries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingSeriesResource" ADD CONSTRAINT "MeetingSeriesResource_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "Meeting"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

