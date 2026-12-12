ALTER TABLE "Song"
  ADD COLUMN "youtubeUrl" TEXT,
  ADD COLUMN "spotifyUrl" TEXT,
  ADD COLUMN "songSelectUrl" TEXT,
  ADD COLUMN "tagIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE INDEX "Song_tagIds_idx" ON "Song" USING GIN ("tagIds");

CREATE TABLE "SongTag" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "normalizedName" TEXT NOT NULL,
  CONSTRAINT "SongTag_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SongTag_normalizedName_key" ON "SongTag" ("normalizedName");
