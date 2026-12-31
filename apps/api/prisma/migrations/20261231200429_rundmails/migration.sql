-- CreateEnum
CREATE TYPE "MessageChannel" AS ENUM ('EMAIL', 'LETTER');

-- CreateTable
CREATE TABLE "SentMessage" (
    "id" TEXT NOT NULL,
    "channel" "MessageChannel" NOT NULL,
    "senderId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SentMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SentMessageRecipient" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,

    CONSTRAINT "SentMessageRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LetterFile" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "content" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LetterFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SentMessage_senderId_createdAt_idx" ON "SentMessage"("senderId", "createdAt");

-- CreateIndex
CREATE INDEX "SentMessage_createdAt_idx" ON "SentMessage"("createdAt");

-- CreateIndex
CREATE INDEX "SentMessageRecipient_personId_idx" ON "SentMessageRecipient"("personId");

-- CreateIndex
CREATE UNIQUE INDEX "SentMessageRecipient_messageId_personId_key" ON "SentMessageRecipient"("messageId", "personId");

-- CreateIndex
CREATE UNIQUE INDEX "LetterFile_messageId_key" ON "LetterFile"("messageId");

-- CreateIndex
CREATE INDEX "LetterFile_createdAt_idx" ON "LetterFile"("createdAt");

-- AddForeignKey
ALTER TABLE "SentMessage" ADD CONSTRAINT "SentMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SentMessageRecipient" ADD CONSTRAINT "SentMessageRecipient_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "SentMessage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SentMessageRecipient" ADD CONSTRAINT "SentMessageRecipient_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LetterFile" ADD CONSTRAINT "LetterFile_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "SentMessage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
