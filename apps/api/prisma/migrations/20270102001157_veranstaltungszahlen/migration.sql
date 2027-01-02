-- CreateEnum
CREATE TYPE "FactUnit" AS ENUM ('COUNT', 'EURO');

-- AlterTable
ALTER TABLE "Offer" ADD COLUMN     "attended" INTEGER;

-- AlterTable

-- AlterTable

-- CreateTable
CREATE TABLE "FactKind" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" "FactUnit" NOT NULL,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "FactKind_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FactKind_name_key" ON "FactKind"("name");
