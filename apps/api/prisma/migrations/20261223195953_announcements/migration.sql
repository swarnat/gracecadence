-- CreateTable
CREATE TABLE "Announcement" (
    "id" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "deleteOn" DATE NOT NULL,
    "mediaType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "content" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Announcement_deleteOn_idx" ON "Announcement"("deleteOn");
