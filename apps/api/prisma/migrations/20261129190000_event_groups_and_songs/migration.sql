ALTER TABLE "EventGroup" ADD COLUMN "description" TEXT NOT NULL DEFAULT '';

CREATE TABLE "Song" (
    "id" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "melody" TEXT NOT NULL,
    "lyrics" TEXT NOT NULL,
    "content" BYTEA NOT NULL,

    CONSTRAINT "Song_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Song_digest_key" ON "Song"("digest");
CREATE INDEX "Song_title_id_idx" ON "Song"("title", "id");
