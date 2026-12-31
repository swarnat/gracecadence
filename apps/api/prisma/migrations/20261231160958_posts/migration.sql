-- CreateEnum
CREATE TYPE "PostState" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "Post" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "state" "PostState" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3),
    "editedAt" TIMESTAMP(3),
    "authorId" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Post_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostRole" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,

    CONSTRAINT "PostRole_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Post_state_publishedAt_idx" ON "Post"("state", "publishedAt");

-- CreateIndex
CREATE INDEX "Post_groupId_state_publishedAt_idx" ON "Post"("groupId", "state", "publishedAt");

-- CreateIndex
CREATE INDEX "Post_authorId_idx" ON "Post"("authorId");

-- CreateIndex
CREATE INDEX "PostRole_roleId_idx" ON "PostRole"("roleId");

-- CreateIndex
CREATE UNIQUE INDEX "PostRole_postId_roleId_key" ON "PostRole"("postId", "roleId");

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostRole" ADD CONSTRAINT "PostRole_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostRole" ADD CONSTRAINT "PostRole_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "GroupRole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
