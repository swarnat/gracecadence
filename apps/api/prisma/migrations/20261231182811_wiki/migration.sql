-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "wikiPageId" TEXT;

-- CreateTable
CREATE TABLE "WikiArea" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "groupId" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "WikiArea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WikiCategory" (
    "id" TEXT NOT NULL,
    "areaId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "WikiCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WikiPage" (
    "id" TEXT NOT NULL,
    "areaId" TEXT NOT NULL,
    "categoryId" TEXT,
    "title" TEXT NOT NULL,
    "text" JSONB NOT NULL,
    "plain" TEXT NOT NULL,
    "search" tsvector GENERATED ALWAYS AS (
      setweight(to_tsvector('public.german_unaccent'::regconfig, title), 'A') ||
      setweight(to_tsvector('public.german_unaccent'::regconfig, plain), 'C')
    ) STORED,
    "editedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "WikiPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WikiVersion" (
    "id" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "text" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "restoredFrom" INTEGER,
    "authorId" TEXT,

    CONSTRAINT "WikiVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WikiPageImage" (
    "id" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "imageId" TEXT NOT NULL,

    CONSTRAINT "WikiPageImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WikiArea_groupId_idx" ON "WikiArea"("groupId");

-- CreateIndex
CREATE INDEX "WikiCategory_areaId_idx" ON "WikiCategory"("areaId");

-- CreateIndex
CREATE INDEX "WikiPage_search_idx" ON "WikiPage" USING GIN ("search");
CREATE INDEX "WikiPage_search_trigram_idx" ON "WikiPage" USING GIN (
  public.song_search_text(title || ' ' || plain) gin_trgm_ops
);

-- CreateIndex
CREATE INDEX "WikiPage_areaId_title_idx" ON "WikiPage"("areaId", "title");

-- CreateIndex
CREATE INDEX "WikiPage_categoryId_idx" ON "WikiPage"("categoryId");

-- CreateIndex
CREATE INDEX "WikiVersion_authorId_idx" ON "WikiVersion"("authorId");

-- CreateIndex
CREATE UNIQUE INDEX "WikiVersion_pageId_number_key" ON "WikiVersion"("pageId", "number");

-- CreateIndex
CREATE INDEX "WikiPageImage_imageId_idx" ON "WikiPageImage"("imageId");

-- CreateIndex
CREATE UNIQUE INDEX "WikiPageImage_pageId_imageId_key" ON "WikiPageImage"("pageId", "imageId");

-- CreateIndex
CREATE INDEX "Service_wikiPageId_idx" ON "Service"("wikiPageId");

-- AddForeignKey
ALTER TABLE "WikiArea" ADD CONSTRAINT "WikiArea_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiCategory" ADD CONSTRAINT "WikiCategory_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "WikiArea"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiPage" ADD CONSTRAINT "WikiPage_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "WikiArea"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiPage" ADD CONSTRAINT "WikiPage_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "WikiCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiVersion" ADD CONSTRAINT "WikiVersion_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "WikiPage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiVersion" ADD CONSTRAINT "WikiVersion_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiPageImage" ADD CONSTRAINT "WikiPageImage_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "WikiPage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WikiPageImage" ADD CONSTRAINT "WikiPageImage_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "Image"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_wikiPageId_fkey" FOREIGN KEY ("wikiPageId") REFERENCES "WikiPage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
