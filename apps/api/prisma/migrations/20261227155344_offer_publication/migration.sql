-- AlterTable
ALTER TABLE "Offer" ADD COLUMN     "description" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "publishedAt" TIMESTAMP(3);
