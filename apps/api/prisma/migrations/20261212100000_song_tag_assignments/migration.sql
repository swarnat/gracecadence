CREATE TABLE "SongTagAssignment" (
  "id" TEXT NOT NULL,
  "songId" TEXT NOT NULL,
  "tagId" TEXT NOT NULL,
  "archivedAt" TIMESTAMP(3),
  CONSTRAINT "SongTagAssignment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SongTagAssignment_songId_tagId_key" ON "SongTagAssignment" ("songId", "tagId");
CREATE INDEX "SongTagAssignment_tagId_archivedAt_idx" ON "SongTagAssignment" ("tagId", "archivedAt");
ALTER TABLE "SongTagAssignment" ADD CONSTRAINT "SongTagAssignment_songId_fkey" FOREIGN KEY ("songId") REFERENCES "Song"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SongTagAssignment" ADD CONSTRAINT "SongTagAssignment_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "SongTag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Carry over existing assignments. Ids without a tag row were orphans and are dropped.
INSERT INTO "SongTagAssignment" ("id", "songId", "tagId")
SELECT DISTINCT ON ("Song"."id", "SongTag"."id")
       gen_random_uuid()::text, "Song"."id", "SongTag"."id"
  FROM "Song"
  CROSS JOIN LATERAL unnest("Song"."tagIds") AS assigned("tagId")
  JOIN "SongTag" ON "SongTag"."id" = assigned."tagId";

-- "tagIds" stays as a mirror for the raw full-text search until that search
-- reads the assignments; a later migration drops it.
