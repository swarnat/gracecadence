-- CreateEnum
CREATE TYPE "OfferApproval" AS ENUM ('AUTOMATIC', 'MANUAL');

-- AlterEnum
ALTER TYPE "GroupPurpose" ADD VALUE 'OFFER';

-- CreateTable
CREATE TABLE "Offer" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "deadline" DATE NOT NULL,
    "capacity" INTEGER NOT NULL,
    "approval" "OfferApproval" NOT NULL,
    "strictOrder" BOOLEAN NOT NULL,
    "minAge" INTEGER,
    "maxAge" INTEGER,
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Offer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfferRole" (
    "id" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "occupies" BOOLEAN NOT NULL,

    CONSTRAINT "OfferRole_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Offer_groupId_key" ON "Offer"("groupId");

-- CreateIndex
CREATE INDEX "OfferRole_roleId_idx" ON "OfferRole"("roleId");

-- CreateIndex
CREATE UNIQUE INDEX "OfferRole_offerId_roleId_key" ON "OfferRole"("offerId", "roleId");

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferRole" ADD CONSTRAINT "OfferRole_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferRole" ADD CONSTRAINT "OfferRole_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "GroupRole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
