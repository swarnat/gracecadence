-- CreateEnum
CREATE TYPE "NewsletterIssueState" AS ENUM ('DRAFT', 'SENDING', 'SENT');

-- CreateTable
CREATE TABLE "Newsletter" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "groupId" TEXT,
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Newsletter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NewsletterSubscription" (
    "id" TEXT NOT NULL,
    "newsletterId" TEXT NOT NULL,
    "personId" TEXT,
    "email" TEXT,
    "token" TEXT NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NewsletterSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NewsletterIssue" (
    "id" TEXT NOT NULL,
    "newsletterId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "text" JSONB NOT NULL,
    "state" "NewsletterIssueState" NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "reachedId" TEXT,
    "recipients" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "NewsletterIssue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NewsletterIssueImage" (
    "id" TEXT NOT NULL,
    "issueId" TEXT NOT NULL,
    "imageId" TEXT NOT NULL,

    CONSTRAINT "NewsletterIssueImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Newsletter_groupId_idx" ON "Newsletter"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "NewsletterSubscription_token_key" ON "NewsletterSubscription"("token");

-- CreateIndex
CREATE INDEX "NewsletterSubscription_personId_idx" ON "NewsletterSubscription"("personId");

-- CreateIndex
CREATE INDEX "NewsletterSubscription_confirmedAt_createdAt_idx" ON "NewsletterSubscription"("confirmedAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "NewsletterSubscription_newsletterId_personId_key" ON "NewsletterSubscription"("newsletterId", "personId");

-- CreateIndex
CREATE UNIQUE INDEX "NewsletterSubscription_newsletterId_email_key" ON "NewsletterSubscription"("newsletterId", "email");

-- CreateIndex
CREATE INDEX "NewsletterIssue_newsletterId_createdAt_idx" ON "NewsletterIssue"("newsletterId", "createdAt");

-- CreateIndex
CREATE INDEX "NewsletterIssue_state_idx" ON "NewsletterIssue"("state");

-- CreateIndex
CREATE INDEX "NewsletterIssueImage_imageId_idx" ON "NewsletterIssueImage"("imageId");

-- CreateIndex
CREATE UNIQUE INDEX "NewsletterIssueImage_issueId_imageId_key" ON "NewsletterIssueImage"("issueId", "imageId");

-- AddForeignKey
ALTER TABLE "Newsletter" ADD CONSTRAINT "Newsletter_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NewsletterSubscription" ADD CONSTRAINT "NewsletterSubscription_newsletterId_fkey" FOREIGN KEY ("newsletterId") REFERENCES "Newsletter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NewsletterSubscription" ADD CONSTRAINT "NewsletterSubscription_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NewsletterIssue" ADD CONSTRAINT "NewsletterIssue_newsletterId_fkey" FOREIGN KEY ("newsletterId") REFERENCES "Newsletter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NewsletterIssueImage" ADD CONSTRAINT "NewsletterIssueImage_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "NewsletterIssue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NewsletterIssueImage" ADD CONSTRAINT "NewsletterIssueImage_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "Image"("id") ON DELETE CASCADE ON UPDATE CASCADE;
