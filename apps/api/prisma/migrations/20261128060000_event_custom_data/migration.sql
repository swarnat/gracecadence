-- CreateTable
CREATE TABLE "EventType" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "entryLabel" TEXT NOT NULL,
    "eventFields" JSONB NOT NULL,
    "entryFields" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "EventType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventCustomData" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "typeId" TEXT,
    "values" JSONB NOT NULL DEFAULT '{}',
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "EventCustomData_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventCustomEntry" (
    "id" TEXT NOT NULL,
    "dataId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "values" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "EventCustomEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EventType_name_key" ON "EventType"("name");

-- CreateIndex
CREATE UNIQUE INDEX "EventCustomData_eventId_key" ON "EventCustomData"("eventId");

-- CreateIndex
CREATE INDEX "EventCustomData_typeId_idx" ON "EventCustomData"("typeId");

-- CreateIndex
CREATE INDEX "EventCustomEntry_dataId_archivedAt_createdAt_id_idx" ON "EventCustomEntry"("dataId", "archivedAt", "createdAt", "id");

-- AddForeignKey
ALTER TABLE "EventCustomData" ADD CONSTRAINT "EventCustomData_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventCustomData" ADD CONSTRAINT "EventCustomData_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "EventType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventCustomEntry" ADD CONSTRAINT "EventCustomEntry_dataId_fkey" FOREIGN KEY ("dataId") REFERENCES "EventCustomData"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

