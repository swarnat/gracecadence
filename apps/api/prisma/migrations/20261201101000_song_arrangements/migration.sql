CREATE TABLE "SongArrangement" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "songId" TEXT NOT NULL REFERENCES "Song"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "defaultKey" TEXT NOT NULL,
  "songBeamerVariant" TEXT,
  "score" BYTEA,
  "scoreSize" INTEGER,
  "scoreChecksum" TEXT,
  "archivedAt" TIMESTAMP(3)
);
CREATE INDEX "SongArrangement_songId_archivedAt_idx" ON "SongArrangement" ("songId", "archivedAt");
CREATE UNIQUE INDEX "SongArrangement_active_name_key" ON "SongArrangement" ("songId", "name") WHERE "archivedAt" IS NULL;
