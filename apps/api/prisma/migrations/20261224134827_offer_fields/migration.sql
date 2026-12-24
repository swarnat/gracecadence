-- CreateEnum
CREATE TYPE "FormFieldKind" AS ENUM ('TEXT', 'NOTE', 'NUMBER', 'DATE', 'YES_NO', 'CHOICE');

-- CreateTable
CREATE TABLE "OfferField" (
    "id" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "kind" "FormFieldKind" NOT NULL,
    "required" BOOLEAN NOT NULL,
    "level" INTEGER NOT NULL,
    "options" TEXT[],
    "archived" BOOLEAN NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "OfferField_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OfferField_offerId_position_idx" ON "OfferField"("offerId", "position");

-- AddForeignKey
ALTER TABLE "OfferField" ADD CONSTRAINT "OfferField_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
