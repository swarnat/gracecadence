-- AlterTable
ALTER TABLE "Settings" ADD COLUMN     "imprintUrl" TEXT,
ADD COLUMN     "privacyUrl" TEXT;

-- CreateTable
CREATE TABLE "EventPublication" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "title" TEXT,
    "description" TEXT NOT NULL DEFAULT '',
    "canceledAt" TIMESTAMP(3),

    CONSTRAINT "EventPublication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeriesPublication" (
    "id" TEXT NOT NULL,
    "seriesId" TEXT NOT NULL,
    "title" TEXT,
    "description" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "SeriesPublication_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EventPublication_eventId_key" ON "EventPublication"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "SeriesPublication_seriesId_key" ON "SeriesPublication"("seriesId");

-- AddForeignKey
ALTER TABLE "EventPublication" ADD CONSTRAINT "EventPublication_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeriesPublication" ADD CONSTRAINT "SeriesPublication_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "AppointmentSeries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
