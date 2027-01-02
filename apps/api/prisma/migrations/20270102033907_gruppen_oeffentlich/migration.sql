-- CreateTable
CREATE TABLE "GroupPublication" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "description" TEXT NOT NULL DEFAULT '',
    "meetingTimes" TEXT NOT NULL DEFAULT '',
    "imageId" TEXT,
    "imageAlt" TEXT NOT NULL DEFAULT '',
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "GroupPublication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupContact" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "nameVisible" BOOLEAN NOT NULL,

    CONSTRAINT "GroupContact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GroupPublication_groupId_key" ON "GroupPublication"("groupId");

-- CreateIndex
CREATE INDEX "GroupPublication_imageId_idx" ON "GroupPublication"("imageId");

-- CreateIndex
CREATE UNIQUE INDEX "GroupContact_groupId_key" ON "GroupContact"("groupId");

-- CreateIndex
CREATE INDEX "GroupContact_personId_idx" ON "GroupContact"("personId");

-- AddForeignKey
ALTER TABLE "GroupPublication" ADD CONSTRAINT "GroupPublication_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupPublication" ADD CONSTRAINT "GroupPublication_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "Image"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupContact" ADD CONSTRAINT "GroupContact_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupContact" ADD CONSTRAINT "GroupContact_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
