-- AlterTable

-- AlterTable

-- CreateTable
CREATE TABLE "MetricClosing" (
    "id" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "source" TEXT NOT NULL,
    "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetricClosing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetricValue" (
    "id" TEXT NOT NULL,
    "closingId" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "campusId" TEXT,
    "eventGroupId" TEXT,
    "groupTypeId" TEXT,
    "statusId" TEXT,
    "value" INTEGER NOT NULL,

    CONSTRAINT "MetricValue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MetricClosing_month_source_key" ON "MetricClosing"("month", "source");

-- CreateIndex
CREATE INDEX "MetricValue_closingId_idx" ON "MetricValue"("closingId");

-- AddForeignKey
ALTER TABLE "MetricValue" ADD CONSTRAINT "MetricValue_closingId_fkey" FOREIGN KEY ("closingId") REFERENCES "MetricClosing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetricValue" ADD CONSTRAINT "MetricValue_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetricValue" ADD CONSTRAINT "MetricValue_eventGroupId_fkey" FOREIGN KEY ("eventGroupId") REFERENCES "EventGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetricValue" ADD CONSTRAINT "MetricValue_groupTypeId_fkey" FOREIGN KEY ("groupTypeId") REFERENCES "GroupType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetricValue" ADD CONSTRAINT "MetricValue_statusId_fkey" FOREIGN KEY ("statusId") REFERENCES "PersonStatus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
