-- AlterTable

-- AlterTable

-- CreateTable
CREATE TABLE "EmbedOrigin" (
    "id" TEXT NOT NULL,
    "origin" TEXT NOT NULL,

    CONSTRAINT "EmbedOrigin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Screen" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "campusId" TEXT,
    "days" INTEGER NOT NULL,
    "announcements" BOOLEAN NOT NULL DEFAULT false,
    "digest" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "Screen_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmbedOrigin_origin_key" ON "EmbedOrigin"("origin");

-- CreateIndex
CREATE UNIQUE INDEX "Screen_digest_key" ON "Screen"("digest");

-- CreateIndex
CREATE INDEX "Screen_campusId_idx" ON "Screen"("campusId");

-- AddForeignKey
ALTER TABLE "Screen" ADD CONSTRAINT "Screen_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
