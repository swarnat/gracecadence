-- CreateTable
CREATE TABLE "GuestRegistration" (
    "id" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "submissionId" TEXT,

    CONSTRAINT "GuestRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GuestRegistration_digest_key" ON "GuestRegistration"("digest");

-- CreateIndex
CREATE UNIQUE INDEX "GuestRegistration_submissionId_key" ON "GuestRegistration"("submissionId");

-- CreateIndex
CREATE INDEX "GuestRegistration_offerId_idx" ON "GuestRegistration"("offerId");

-- CreateIndex
CREATE INDEX "GuestRegistration_expiresAt_idx" ON "GuestRegistration"("expiresAt");

-- AddForeignKey
ALTER TABLE "GuestRegistration" ADD CONSTRAINT "GuestRegistration_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuestRegistration" ADD CONSTRAINT "GuestRegistration_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "RegistrationBundle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
