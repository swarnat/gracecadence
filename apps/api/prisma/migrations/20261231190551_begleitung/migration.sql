-- CreateEnum
CREATE TYPE "FollowUpSource" AS ENUM ('MANUAL', 'CONTACT');

-- AlterEnum
ALTER TYPE "NotificationCategory" ADD VALUE 'TASK';

-- CreateTable
CREATE TABLE "FollowUp" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "responsibleId" TEXT,
    "source" "FollowUpSource" NOT NULL DEFAULT 'MANUAL',
    "title" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "dueOn" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "result" TEXT NOT NULL DEFAULT '',
    "consent" TEXT,
    "remindedAt" TIMESTAMP(3),
    "notices" INTEGER NOT NULL DEFAULT 1,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "FollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactForm" (
    "id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "intro" TEXT NOT NULL,
    "consent" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,

    CONSTRAINT "ContactForm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactOccasion" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "ContactOccasion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactRoute" (
    "id" TEXT NOT NULL,
    "campusId" TEXT,
    "occasionId" TEXT,
    "responsibleId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "ContactRoute_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FollowUp_personId_completedAt_idx" ON "FollowUp"("personId", "completedAt");

-- CreateIndex
CREATE INDEX "FollowUp_responsibleId_completedAt_dueOn_idx" ON "FollowUp"("responsibleId", "completedAt", "dueOn");

-- CreateIndex
CREATE INDEX "FollowUp_completedAt_dueOn_idx" ON "FollowUp"("completedAt", "dueOn");

-- CreateIndex
CREATE INDEX "ContactRoute_responsibleId_idx" ON "ContactRoute"("responsibleId");

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_responsibleId_fkey" FOREIGN KEY ("responsibleId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactRoute" ADD CONSTRAINT "ContactRoute_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactRoute" ADD CONSTRAINT "ContactRoute_occasionId_fkey" FOREIGN KEY ("occasionId") REFERENCES "ContactOccasion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactRoute" ADD CONSTRAINT "ContactRoute_responsibleId_fkey" FOREIGN KEY ("responsibleId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
