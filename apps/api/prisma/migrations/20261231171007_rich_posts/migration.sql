-- The text of a post becomes a document. Existing texts keep their paragraphs
-- and line breaks; formatting characters stay in them as they were typed.
ALTER TABLE "Post" ADD COLUMN "document" JSONB;

UPDATE "Post" SET "document" = jsonb_build_object(
  'type', 'doc',
  'content', (
    SELECT jsonb_agg(
      jsonb_build_object('type', 'paragraph', 'content', (
        SELECT jsonb_agg(part ORDER BY number, position)
        FROM regexp_split_to_table(trim(paragraph, E' \n\r'), E'\r?\n')
          WITH ORDINALITY AS lines(line, number)
        CROSS JOIN LATERAL (VALUES
          (1, CASE WHEN number > 1 THEN jsonb_build_object('type', 'hardBreak') END),
          (2, CASE WHEN line <> '' THEN jsonb_build_object('type', 'text', 'text', line) END)
        ) AS parts(position, part)
        WHERE part IS NOT NULL
      )) ORDER BY place
    )
    FROM regexp_split_to_table("text", E'\r?\n[ \t]*\r?\n')
      WITH ORDINALITY AS paragraphs(paragraph, place)
    WHERE trim(paragraph, E' \n\r') <> ''
  )
);

ALTER TABLE "Post" DROP COLUMN "text";
ALTER TABLE "Post" RENAME COLUMN "document" TO "text";
ALTER TABLE "Post" ALTER COLUMN "text" SET NOT NULL;

-- CreateTable
CREATE TABLE "PostImage" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "imageId" TEXT NOT NULL,

    CONSTRAINT "PostImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PostImage_imageId_idx" ON "PostImage"("imageId");

-- CreateIndex
CREATE UNIQUE INDEX "PostImage_postId_imageId_key" ON "PostImage"("postId", "imageId");

-- AddForeignKey
ALTER TABLE "PostImage" ADD CONSTRAINT "PostImage_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostImage" ADD CONSTRAINT "PostImage_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "Image"("id") ON DELETE CASCADE ON UPDATE CASCADE;
