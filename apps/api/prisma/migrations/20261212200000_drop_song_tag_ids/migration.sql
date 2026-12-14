-- Song tags live in SongTagAssignment since 20261212100000.
DROP INDEX IF EXISTS "Song_tagIds_idx";
ALTER TABLE "Song" DROP COLUMN "tagIds";
