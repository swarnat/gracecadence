-- CreateEnum
CREATE TYPE "NotificationCategory" AS ENUM ('POST');

-- CreateEnum
CREATE TYPE "NotificationMail" AS ENUM ('IMMEDIATE', 'DAILY', 'WEEKLY', 'NEVER');

-- AlterEnum
ALTER TYPE "PostState" ADD VALUE 'SCHEDULED';

-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "notices" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "publishAt" TIMESTAMP(3);

-- AlterTable

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "subjectId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),
    "mailedAt" TIMESTAMP(3),

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "mail" "NotificationMail" NOT NULL,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Notification_personId_createdAt_idx" ON "Notification"("personId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_createdAt_idx" ON "Notification"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_personId_category_subjectId_key" ON "Notification"("personId", "category", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationPreference_personId_category_key" ON "NotificationPreference"("personId", "category");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
